import { error, json, readJson, requireUser, type Handler } from '../../../../server/lib';
import { updateMemoryFact } from '../../../../server/memory';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPatch: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!Number.isInteger(id) || id <= 0) return error('记忆卡片 id 不正确');

  const body = (await readJson<{ statement?: unknown; confidence?: unknown; status?: unknown }>(request)) ?? {};
  const fact = await updateMemoryFact(env, user.id, id, body);
  return fact ? json({ fact }) : error('没有找到这条记忆卡片', 404);
};

export const onRequestDelete: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!Number.isInteger(id) || id <= 0) return error('记忆卡片 id 不正确');

  const res = await env.DB.prepare('DELETE FROM learner_memory_facts WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .run();
  if (!res.meta.changes) return error('没有找到这条记忆卡片', 404);
  return json({ ok: true });
};
