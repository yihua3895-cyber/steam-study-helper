import { json, readJson, requireUser, str, type Handler } from '../../../server/lib';

const FIELDS = 'nickname, school, grade, class_name';
const EMPTY = { nickname: '', school: '', grade: '', class_name: '' };

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const profile = await env.DB.prepare(`SELECT ${FIELDS} FROM profiles WHERE user_id = ?`).bind(user.id).first();
  return json({ username: user.username, ...(profile ?? EMPTY) });
};

export const onRequestPut: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const b = (await readJson<Record<string, unknown>>(request)) ?? {};
  await env.DB.prepare(
    `INSERT INTO profiles (user_id, nickname, school, grade, class_name, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET nickname=?2, school=?3, grade=?4, class_name=?5, updated_at=datetime('now')`,
  )
    .bind(user.id, str(b.nickname, 30).trim(), str(b.school, 60).trim(), str(b.grade, 20).trim(), str(b.class_name, 20).trim())
    .run();
  const profile = await env.DB.prepare(`SELECT ${FIELDS} FROM profiles WHERE user_id = ?`).bind(user.id).first();
  return json({ username: user.username, ...(profile ?? EMPTY) });
};
