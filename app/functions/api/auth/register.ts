import { error, hashPassword, json, readJson, startSession, type Handler } from '../../../server/lib';

export const onRequestPost: Handler = async ({ request, env }) => {
  const body = await readJson<{ username?: string; password?: string; nickname?: string }>(request);
  const username = body?.username?.trim() ?? '';
  const password = body?.password ?? '';
  const nickname = (body?.nickname ?? '').trim().slice(0, 30);
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return error('用户名需为 3～20 位字母、数字或下划线');
  if (password.length < 8) return error('密码至少 8 位');

  const exists = await env.DB.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first();
  if (exists) return error('这个用户名已被注册');

  let id: number;
  try {
    const res = await env.DB.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)')
      .bind(username, await hashPassword(password))
      .run();
    id = res.meta.last_row_id;
  } catch (e) {
    if (String(e).includes('UNIQUE')) return error('这个用户名已被注册');
    throw e;
  }
  await env.DB.prepare('INSERT INTO profiles (user_id, nickname) VALUES (?, ?)').bind(id, nickname || username).run();

  const cookie = await startSession(env, id, request);
  return json({ user: { id, username } }, 201, { 'set-cookie': cookie });
};
