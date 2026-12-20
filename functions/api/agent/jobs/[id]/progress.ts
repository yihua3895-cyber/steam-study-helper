import { error, json, readJson, type Handler } from '../../../../../server/lib';
import { jobView, readClaimToken, reportProgress } from '../../../../../server/jobs';

export const onRequestPost: Handler = async ({ request, env, params }) => {
  const id = Number(Array.isArray(params.id) ? params.id[0] : params.id);
  if (!Number.isInteger(id) || id <= 0) return error('任务 id 不正确');

  const body = await readJson<{ stage?: unknown; progress?: unknown; log?: unknown; claim_token?: unknown }>(request);
  if (!body) return error('请求体必须是 JSON');

  const claimToken = readClaimToken(request, body);
  const job = await reportProgress(
    env,
    id,
    {
      stage: body.stage,
      progress: body.progress,
      log: body.log,
    },
    claimToken,
  );
  return job ? json({ job: jobView(job) }) : error('任务不存在、已结束或领取凭据已失效', 409);
};
