import { error, json, readJson, requireUser, type Handler } from '../../../server/lib';
import { createExplainJob, jobView, latestJob } from '../../../server/jobs';
import { findOwnMistake } from '../../../server/mistakes';

export const onRequestGet: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const mistakeId = Number(new URL(request.url).searchParams.get('mistake_id'));
  if (!Number.isInteger(mistakeId) || mistakeId <= 0) return error('mistake_id 不正确');
  const job = await latestJob(env, user.id, mistakeId);
  return json({ job: job ? jobView(job) : null });
};

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const body = await readJson<{ mistake_id?: unknown }>(request);
  const mistakeId = Number(body?.mistake_id);
  if (!Number.isInteger(mistakeId) || mistakeId <= 0) return error('mistake_id 不正确');
  if (!(await findOwnMistake(env, user.id, mistakeId))) return error('没有找到这道错题', 404);

  const created = await createExplainJob(env, user.id, mistakeId);
  if (!created) return error('创建讲解任务失败', 500);
  return json({ job: jobView(created.job), created: created.created }, created.created ? 201 : 200);
};
