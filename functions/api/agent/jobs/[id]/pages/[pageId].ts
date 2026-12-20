import { error, type Handler } from '../../../../../../server/lib';
import { imageResponse, type StoredImage } from '../../../../../../server/images';
import { findProcessingJob, readClaimToken } from '../../../../../../server/jobs';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

/** worker 读取正在切分的试卷原页图片。 */
export const onRequestGet: Handler = async ({ request, env, params }) => {
  const job = await findProcessingJob(env, idOf(params.id), readClaimToken(request));
  if (!job || job.kind !== 'segment' || !job.paper_id) {
    return error('任务不存在、未在切题中或领取凭据已失效', 409);
  }
  const page = await env.DB.prepare(
    'SELECT id, r2_key, content_type FROM paper_pages WHERE id = ? AND paper_id = ? AND user_id = ?',
  )
    .bind(idOf(params.pageId), job.paper_id, job.user_id)
    .first<StoredImage>();
  return page ? imageResponse(env, page) : error('没有找到该页图片', 404);
};
