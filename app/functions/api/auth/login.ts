import { error, json, readJson, startSession, verifyPassword, type Handler } from '../../../server/lib';

export const onRequestPost: Handler = async ({ request, env }) => {
  const body = await readJson<{ username?: string; password?: string }>(request);
  const username = body?.username?.trim() ?? '';
  const password = body?.password ?? '';
  if (!username || !password) return error('请输入用户名和密码');

  const row = await env.DB.prepare('SELECT id, username, password_hash FROM users WHERE username = ?')
    .bind(username)
    .first<{ id: number; username: string; password_hash: string }>();
  if (!row || !(await verifyPassword(password, row.password_hash))) return error('用户名或密码不正确', 401);

  const cookie = await startSession(env, row.id, request);
  return json({ user: { id: row.id, username: row.username } }, 200, { 'set-cookie': cookie });
};
