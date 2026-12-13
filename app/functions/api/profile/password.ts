import {
  error,
  hashPassword,
  json,
  readJson,
  readSessionToken,
  requireUser,
  sha256,
  verifyPassword,
  type Handler,
} from '../../../server/lib';

export const onRequestPut: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const b = await readJson<{ oldPassword?: string; newPassword?: string }>(request);
  if (!b?.oldPassword || !b.newPassword) return error('请填写旧密码和新密码');
  if (b.newPassword.length < 8) return error('新密码至少 8 位');
  const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(b.oldPassword, row.password_hash))) return error('旧密码不正确', 403);

  const currentToken = readSessionToken(request);
  const currentHash = currentToken ? await sha256(currentToken) : null;
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(b.newPassword), user.id),
    currentHash
      ? env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, currentHash)
      : env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
  ]);
  return json({ ok: true });
};
