import { json, type Handler } from '../../../server/lib';
import { claimNextJob, finishJob, jobView } from '../../../server/jobs';
import { findOwnMistake, listKnowledgePoints } from '../../../server/mistakes';

export const onRequestGet: Handler = async ({ env }) => {
  const job = await claimNextJob(env);
  if (!job) return json({ job: null });

  const mistake = await findOwnMistake(env, job.user_id, job.mistake_id);
  if (!mistake) {
    await finishJob(env, job.id, 'failed', '', '错题不存在或已被删除');
    return json({ job: null });
  }
  const knowledge_points = job.kind === 'ocr' ? await listKnowledgePoints(env) : undefined;
  return json({ job: { ...jobView(job), mistake, knowledge_points } });
};
