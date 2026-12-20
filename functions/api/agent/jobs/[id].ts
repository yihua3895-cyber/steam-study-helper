import { error, json, readJson, type Handler } from '../../../../server/lib';
import { jobView, readClaimToken } from '../../../../server/jobs';
import { completeJobWithOutputs } from '../../../../server/pipeline';

export const onRequestPut: Handler = async ({ request, env, params }) => {
  const id = Number(Array.isArray(params.id) ? params.id[0] : params.id);
  if (!Number.isInteger(id) || id <= 0) return error('任务 id 不正确');

  const body = await readJson<{
    status?: unknown;
    result?: unknown;
    error?: unknown;
    outputs?: unknown;
    claim_token?: unknown;
  }>(request);
  if (body?.status !== 'done' && body?.status !== 'failed') return error('任务状态只能是 done 或 failed');
  const result = typeof body.result === 'string' ? body.result : '';
  const failure = typeof body.error === 'string' ? body.error : '';
  if (body.status === 'done' && !result.trim()) return error('完成任务时必须返回 result');

  const claimToken = readClaimToken(request, body);
  const completed = await completeJobWithOutputs(
    env,
    id,
    {
      status: body.status,
      result,
      error: failure,
      outputs: body.outputs,
    },
    claimToken,
  );
  if (!completed.ok) return error(completed.error, completed.status);
  return json({ job: jobView(completed.job) });
};
