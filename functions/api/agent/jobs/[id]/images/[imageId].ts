import { error, type Handler } from '../../../../../../server/lib';
import { imageResponse, type StoredImage } from '../../../../../../server/images';
import { findProcessingJob, readClaimToken } from '../../../../../../server/jobs';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

/** worker 只能读取自己正在处理的识别任务所属错题的图片。 */
export const onRequestGet: Handler = async ({ request, env, params }) => {
  const job = await findProcessingJob(env, idOf(params.id), readClaimToken(request));
  if (!job || (job.kind !== 'ocr' && job.kind !== 'transcribe') || !job.mistake_id) {
    return error('任务不存在、未在识别中或领取凭据已失效', 409);
  }
  const img = await env.DB.prepare(
    'SELECT id, r2_key, content_type FROM mistake_images WHERE id = ? AND mistake_id = ? AND user_id = ?',
  )
    .bind(idOf(params.imageId), job.mistake_id, job.user_id)
    .first<StoredImage>();
  return img ? imageResponse(env, img) : error('没有找到图片', 404);
};
