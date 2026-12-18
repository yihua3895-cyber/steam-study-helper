import { error, json, requireUser, type Handler } from '../../../server/lib';
import { findOwnJob, jobView } from '../../../server/jobs';

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const id = Number(Array.isArray(params.id) ? params.id[0] : params.id);
  const job = await findOwnJob(env, user.id, id);
  return job ? json({ job: jobView(job) }) : error('没有找到这个任务', 404);
};
