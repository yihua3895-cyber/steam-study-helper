import { error, json, readJson, requireUser, STATUSES, type Handler } from '../../../../server/lib';
import { findOwnMistake, parseMistake, setKnowledgePoints } from '../../../../server/mistakes';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);
const NOT_FOUND = '没有找到这道错题';

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const item = await findOwnMistake(env, user.id, idOf(params.id));
  return item ? json({ item }) : error(NOT_FOUND, 404);
};

export const onRequestPut: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!(await findOwnMistake(env, user.id, id))) return error(NOT_FOUND, 404);
  const body = (await readJson<Record<string, unknown>>(request)) ?? {};

  // 只改状态（详情页的快捷切换）
  if (Object.keys(body).length === 1 && 'status' in body) {
    if (!(STATUSES as readonly string[]).includes(body.status as string)) return error('状态不正确');
    await env.DB.prepare("UPDATE mistakes SET status = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?")
      .bind(body.status as string, id, user.id)
      .run();
    return json({ item: await findOwnMistake(env, user.id, id) });
  }

  const parsed = parseMistake(body);
  if (typeof parsed === 'string') return error(parsed);
  await env.DB.prepare(
    `UPDATE mistakes SET source=?, stem=?, my_answer=?, correct_answer=?, error_causes=?, error_note=?, correction=?, status=?,
     updated_at=datetime('now') WHERE id = ? AND user_id = ?`,
  )
    .bind(
      parsed.source,
      parsed.stem,
      parsed.my_answer,
      parsed.correct_answer,
      JSON.stringify(parsed.error_causes),
      parsed.error_note,
      parsed.correction,
      parsed.status,
      id,
      user.id,
    )
    .run();
  await setKnowledgePoints(env, id, parsed.kp_ids);
  return json({ item: await findOwnMistake(env, user.id, id) });
};

export const onRequestDelete: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!(await findOwnMistake(env, user.id, id))) return error(NOT_FOUND, 404);
  const { results } = await env.DB.prepare('SELECT r2_key FROM mistake_images WHERE mistake_id = ? AND user_id = ?')
    .bind(id, user.id)
    .all<{ r2_key: string }>();
  if (results.length) await env.FILES.delete(results.map((r) => r.r2_key));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM mistake_images WHERE mistake_id = ?').bind(id),
    env.DB.prepare('DELETE FROM mistake_kps WHERE mistake_id = ?').bind(id),
    env.DB.prepare('DELETE FROM mistakes WHERE id = ? AND user_id = ?').bind(id, user.id),
  ]);
  return json({ ok: true });
};
