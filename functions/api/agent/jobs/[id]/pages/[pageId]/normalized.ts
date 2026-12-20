import { error, json, type Handler } from '../../../../../../../server/lib';
import { findProcessingJob, readClaimToken } from '../../../../../../../server/jobs';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

/** worker 上传摆正与压缩后的试卷页面图片。 */
export const onRequestPut: Handler = async ({ request, env, params }) => {
  const form = await request.formData().catch(() => null);
  const claimToken = readClaimToken(request, null, form);
  const job = await findProcessingJob(env, idOf(params.id), claimToken);
  if (!job || job.kind !== 'segment' || !job.paper_id) {
    return error('任务不存在、已结束或领取凭据已失效', 409);
  }

  const pageId = idOf(params.pageId);
  const owned = await env.DB.prepare('SELECT id FROM paper_pages WHERE id = ? AND paper_id = ? AND user_id = ?')
    .bind(pageId, job.paper_id, job.user_id)
    .first<{ id: number }>();
  if (!owned) return error('没有找到该试卷页面', 404);

  const file = form?.get('file');
  if (!file || typeof file === 'string') return error('缺少摆正后的图片文件');

  const rotationRaw = Number(form?.get('rotation') ?? 0);
  const rotation = rotationRaw === 90 || rotationRaw === 180 || rotationRaw === 270 ? rotationRaw : 0;
  const width = Number(form?.get('width') ?? 0) || null;
  const height = Number(form?.get('height') ?? 0) || null;

  const key = `u${job.user_id}/papers/${job.paper_id}/norm_${pageId}_${crypto.randomUUID()}.jpg`;
  await env.FILES.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type || 'image/jpeg' },
  });

  await env.DB.prepare(
    'UPDATE paper_pages SET normalized_r2_key = ?, rotation = ?, width = ?, height = ? WHERE id = ? AND paper_id = ? AND user_id = ?',
  )
    .bind(key, rotation, width, height, pageId, job.paper_id, job.user_id)
    .run();

  return json({ ok: true, rotation, width, height });
};
