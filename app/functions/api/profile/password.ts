import { error, hashPassword, json, readJson, requireUser, verifyPassword, type Handler } from '../../../server/lib';

export const onRequestPut: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const b = await readJson<{ oldPassword?: string; newPassword?: string }>(request);
  if (!b?.oldPassword || !b.newPassword) return error('请填写旧密码和新密码');
  if (b.newPassword.length < 8) return error('新密码至少 8 位');
  const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(b.oldPassword, row.password_hash))) return error('旧密码不正确', 403);
  await env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(b.newPassword), user.id).run();
  return json({ ok: true });
};
