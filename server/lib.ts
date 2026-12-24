export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  AGENT_TOKEN?: string;
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_BASE_URL?: string;
  DEEPSEEK_MODEL?: string;
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_BASE_URL?: string;
  GEMINI_MODEL?: string;
}

export type UserRole = 'student' | 'teacher';

export interface User {
  id: number;
  username: string;
  role?: UserRole;
}

export interface Data extends Record<string, unknown> {
  user?: User;
}

export type Handler = PagesFunction<Env, string, Data>;

export const SESSION_COOKIE = 'steam_session';
const SESSION_DAYS = 14;
const PBKDF2_ITERATIONS = 100_000;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

export function error(message: string, status = 400): Response {
  return json({ error: message }, status);
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return ['pbkdf2', PBKDF2_ITERATIONS, b64(salt), b64(hash)].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, expected] = stored.split('$');
  if (scheme !== 'pbkdf2' || !iter || !salt || !expected) return false;
  const actual = new Uint8Array(await pbkdf2(password, unb64(salt), Number(iter)));
  const exp = unb64(expected);
  if (actual.length !== exp.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ exp[i];
  return diff === 0;
}

export async function sha256(text: string): Promise<string> {
  return b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

function sessionCookie(token: string, maxAge: number, request: Request): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function startSession(env: Env, userId: number, request: Request): Promise<string> {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), userId, expires)
    .run();
  return sessionCookie(token, SESSION_DAYS * 86400, request);
}

export function clearSessionCookie(request: Request): string {
  return sessionCookie('', 0, request);
}

export function readSessionToken(request: Request): string | null {
  const cookie = request.headers.get('cookie') ?? '';
  for (const part of cookie.split(';')) {
    const [k, v] = part.trim().split('=');
    if (k === SESSION_COOKIE && v) return v;
  }
  return null;
}

export async function userFromSession(env: Env, request: Request): Promise<User | null> {
  const token = readSessionToken(request);
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(await sha256(token), new Date().toISOString())
    .first<User>();
  return row ?? null;
}

export function requireUser(data: Data): User {
  if (!data.user) throw new Error('unauthenticated');
  return data.user;
}

export async function requireTeacher(env: Env, data: Data): Promise<User | null> {
  const user = requireUser(data);
  if (user.role === 'teacher') return user;
  if (user.role === 'student') return null;
  const row = await env.DB.prepare('SELECT role FROM users WHERE id = ?').bind(user.id).first<{ role: UserRole }>();
  if (row?.role === 'teacher') {
    user.role = 'teacher';
    return user;
  }
  return null;
}

export const STATUSES = ['todo', 'corrected', 'review'] as const;
export const ERROR_CAUSES = ['概念不清', '审题错误', '方法不会', '计算错误', '粗心'] as const;

export const str = (v: unknown, max = 5000): string => (typeof v === 'string' ? v.slice(0, max) : '');
