import { error, json, readJson, requireUser, str, type Handler } from '../../../../server/lib';
import { createJob, jobView } from '../../../../server/jobs';
import { findOwnMistake } from '../../../../server/mistakes';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  const existing = await findOwnMistake(env, user.id, id);
  if (!existing) return error('没有找到这道错题', 404);

  const body = await readJson<{ stem?: unknown }>(request);
  const stem = str(body?.stem, 5000).trim();
  if (!stem) return error('请先核对并填写题干');

  await env.DB.prepare(
    `UPDATE mistakes SET stem = ?, pipeline_state = 'solving', updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
  )
    .bind(stem, id, user.id)
    .run();

  const created = await createJob(env, user.id, id, 'solve');
  if (!created) return error('创建解题任务失败', 500);

  return json({
    item: await findOwnMistake(env, user.id, id),
    job: jobView(created.job),
  });
};
