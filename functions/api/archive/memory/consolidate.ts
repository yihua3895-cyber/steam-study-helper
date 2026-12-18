import { error, json, requireUser, type Handler } from '../../../../server/lib';
import { findOwnJob, jobView } from '../../../../server/jobs';
import { enqueueMemoryConsolidation } from '../../../../server/memory';

export const onRequestPost: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const jobId = await enqueueMemoryConsolidation(env, user.id);
  if (!jobId) return error('无法创建记忆整理任务', 500);
  const job = await findOwnJob(env, user.id, jobId);
  return json({ job: job ? jobView(job) : null }, 201);
};
