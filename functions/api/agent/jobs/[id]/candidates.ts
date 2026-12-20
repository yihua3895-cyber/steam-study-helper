import { error, json, str, type Handler } from '../../../../../server/lib';
import { findProcessingJob, readClaimToken } from '../../../../../server/jobs';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

/** worker 上传单道候选题的裁切图与元数据。 */
export const onRequestPost: Handler = async ({ request, env, params }) => {
  const form = await request.formData().catch(() => null);
  const claimToken = readClaimToken(request, null, form);
  const job = await findProcessingJob(env, idOf(params.id), claimToken);
  if (!job || job.kind !== 'segment' || !job.paper_id) {
    return error('任务不存在、已结束或领取凭据已失效', 409);
  }

  const file = form?.get('file');
  const metaRaw = form?.get('meta');
  if (!file || typeof file === 'string') return error('缺少候选题裁切图');
  if (typeof metaRaw !== 'string') return error('缺少候选题元数据');

  let meta: Record<string, unknown>;
  try {
    meta = JSON.parse(metaRaw) as Record<string, unknown>;
  } catch {
    return error('候选题元数据不是合法 JSON');
  }

  const pageId = Number(meta.page_id);
  const ownedPage = await env.DB.prepare('SELECT id FROM paper_pages WHERE id = ? AND paper_id = ? AND user_id = ?')
    .bind(pageId, job.paper_id, job.user_id)
    .first<{ id: number }>();
  if (!ownedPage) return error('page_id 不属于当前试卷批次', 400);

  const label = str(meta.label, 60).trim();
  const bbox = Array.isArray(meta.bbox) ? meta.bbox.map(Number).filter(Number.isFinite).slice(0, 4) : [];
  const suspectedWrong = meta.suspected_wrong ? 1 : 0;
  const wrongEvidence = str(meta.wrong_evidence, 200).trim();
  const continuesNext = meta.continues_next ? 1 : 0;

  const key = `u${job.user_id}/papers/${job.paper_id}/crop_${crypto.randomUUID()}.jpg`;
  await env.FILES.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type || 'image/jpeg' },
  });

  const inserted = await env.DB.prepare(
    `INSERT INTO paper_candidates
       (paper_id, page_id, user_id, label, bbox, crop_r2_key, suspected_wrong, wrong_evidence, continues_next)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      job.paper_id,
      pageId,
      job.user_id,
      label,
      JSON.stringify(bbox),
      key,
      suspectedWrong,
      wrongEvidence,
      continuesNext,
    )
    .run();

  return json(
    {
      candidate: {
        id: Number(inserted.meta.last_row_id),
        page_id: pageId,
        label,
        bbox,
        suspected_wrong: Boolean(suspectedWrong),
        wrong_evidence: wrongEvidence,
        continues_next: Boolean(continuesNext),
      },
    },
    201,
  );
};
