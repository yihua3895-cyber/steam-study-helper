import { error, type Handler } from '../../../../../../server/lib';
import { imageResponse, type StoredImage } from '../../../../../../server/images';
import { findProcessingJob } from '../../../../../../server/jobs';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

/** worker 读取正在切分的试卷原页图片。 */
export const onRequestGet: Handler = async ({ env, params }) => {
  const job = await findProcessingJob(env, idOf(params.id));
  if (!job || job.kind !== 'segment' || !job.paper_id) {
    return error('任务不存在或未在切题中', 404);
  }
  const page = await env.DB.prepare(
    'SELECT id, r2_key, content_type FROM paper_pages WHERE id = ? AND paper_id = ? AND user_id = ?',
  )
    .bind(idOf(params.pageId), job.paper_id, job.user_id)
    .first<StoredImage>();
  return page ? imageResponse(env, page) : error('没有找到该页图片', 404);
};
