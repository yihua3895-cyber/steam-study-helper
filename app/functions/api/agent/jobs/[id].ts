import { error, json, readJson, type Handler } from '../../../../server/lib';
import { finishJob, jobView } from '../../../../server/jobs';
import { applyJobOutputs } from '../../../../server/pipeline';

export const onRequestPut: Handler = async ({ request, env, params }) => {
  const id = Number(Array.isArray(params.id) ? params.id[0] : params.id);
  if (!Number.isInteger(id) || id <= 0) return error('任务 id 不正确');

  const body = await readJson<{ status?: unknown; result?: unknown; error?: unknown; outputs?: unknown }>(request);
  if (body?.status !== 'done' && body?.status !== 'failed') return error('任务状态只能是 done 或 failed');
  const result = typeof body.result === 'string' ? body.result : '';
  const failure = typeof body.error === 'string' ? body.error : '';
  if (body.status === 'done' && !result.trim()) return error('完成任务时必须返回 result');

  const job = await finishJob(env, id, body.status, result, failure);
  if (!job) return error('任务不存在或已结束', 409);

  await applyJobOutputs(env, job, {
    status: body.status,
    result,
    error: failure,
    outputs: body.outputs,
  });

  return json({ job: jobView(job) });
};
