import { error, json, str, type Handler } from '../../../../../server/lib';
import { findProcessingJob, readClaimToken } from '../../../../../server/jobs';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);
const UUID_JPG_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i;

/** worker 上传单道候选题的裁切图、可选大题共享图与元数据。 */
export const onRequestPost: Handler = async ({ request, env, params }) => {
  const form = await request.formData().catch(() => null);
  const claimToken = readClaimToken(request, null, form);
  const job = await findProcessingJob(env, idOf(params.id), claimToken);
  if (!job || job.kind !== 'segment' || !job.paper_id) {
    return error('任务不存在、已结束或领取凭据已失效', 409);
  }

  const file = form?.get('file');
  const parentFile = form?.get('parent_file');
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
  const parentLabel = str(meta.parent_label, 40).trim();
  const subLabel = str(meta.sub_label, 40).trim();
  const previewStem = str(meta.preview_stem, 300).trim();
  const bbox = Array.isArray(meta.bbox) ? meta.bbox.map(Number).filter(Number.isFinite).slice(0, 4) : [];
  const suspectedWrong = meta.suspected_wrong ? 1 : 0;
  const wrongEvidence = str(meta.wrong_evidence, 200).trim();
  const continuesNext = meta.continues_next ? 1 : 0;
  const resetPage = Boolean(meta.reset_page);

  const allowedPaperPrefix = `u${job.user_id}/papers/${job.paper_id}/`;
  const allowedParentPrefix = `${allowedPaperPrefix}parent_`;

  // P2-3 & P1-3: 复用已有共享大题图时，禁止与 reset_page 同时使用，并严格校验格式与同页归属
  let parentCropKey: string | null = null;
  if (!(parentFile && typeof parentFile !== 'string') && meta.parent_crop_r2_key !== undefined && meta.parent_crop_r2_key !== null && meta.parent_crop_r2_key !== '') {
    if (resetPage) {
      return error('重置页面时不能复用旧共享大题图', 400);
    }
    if (typeof meta.parent_crop_r2_key !== 'string' || !meta.parent_crop_r2_key.startsWith(allowedParentPrefix)) {
      return error('parent_crop_r2_key 不属于当前批次', 400);
    }
    const suffix = meta.parent_crop_r2_key.slice(allowedParentPrefix.length);
    if (!UUID_JPG_RE.test(suffix)) {
      return error('parent_crop_r2_key 格式不正确', 400);
    }
    const existingParent = await env.DB.prepare(
      `SELECT 1 AS ok FROM paper_candidates
       WHERE paper_id = ? AND page_id = ? AND user_id = ? AND parent_crop_r2_key = ? LIMIT 1`,
    )
      .bind(job.paper_id, pageId, job.user_id, meta.parent_crop_r2_key)
      .first<{ ok: number }>();
    if (!existingParent) {
      return error('引用的共享大题图不存在于当前页面', 400);
    }
    parentCropKey = meta.parent_crop_r2_key;
  }

  // P1-3: 当 worker 重试整页切题上传第 1 题时，幂等清理该页上次未导入的半成品候选题与 R2 裁切图，同时排除仍被保留候选题引用的共享父图
  if (resetPage) {
    const { results: staleRows } = await env.DB.prepare(
      `SELECT crop_r2_key, parent_crop_r2_key FROM paper_candidates
       WHERE paper_id = ? AND page_id = ? AND user_id = ? AND mistake_id IS NULL`,
    )
      .bind(job.paper_id, pageId, job.user_id)
      .all<{ crop_r2_key: string; parent_crop_r2_key: string | null }>();
    if (staleRows.length > 0) {
      await env.DB.prepare(
        `DELETE FROM paper_candidates
         WHERE paper_id = ? AND page_id = ? AND user_id = ? AND mistake_id IS NULL`,
      )
        .bind(job.paper_id, pageId, job.user_id)
        .run();
      const { results: keptRows } = await env.DB.prepare(
        `SELECT crop_r2_key, parent_crop_r2_key FROM paper_candidates
         WHERE paper_id = ? AND user_id = ?`,
      )
        .bind(job.paper_id, job.user_id)
        .all<{ crop_r2_key: string; parent_crop_r2_key: string | null }>();
      const keptKeys = new Set(
        keptRows
          .flatMap((r) => [r.crop_r2_key, r.parent_crop_r2_key])
          .filter((k): k is string => typeof k === 'string' && k.length > 0),
      );
      const staleKeys = [
        ...new Set(
          staleRows
            .flatMap((r) => [r.crop_r2_key, r.parent_crop_r2_key])
            .filter((k): k is string => typeof k === 'string' && k.startsWith(allowedPaperPrefix) && !keptKeys.has(k)),
        ),
      ];
      if (staleKeys.length > 0) {
        await env.FILES.delete(staleKeys).catch((e) => console.error('R2 stale page cleanup failed:', e));
      }
    }
  }

  // P1-4: 仅跟踪本次请求新建的 R2 key，数据库写入失败时做补偿清理，不触碰其他候选题复用的共享 key
  const createdKeys: string[] = [];
  const key = `${allowedPaperPrefix}crop_${crypto.randomUUID()}.jpg`;
  try {
    await env.FILES.put(key, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type || 'image/jpeg' },
    });
    createdKeys.push(key);

    if (parentFile && typeof parentFile !== 'string') {
      parentCropKey = `${allowedParentPrefix}${crypto.randomUUID()}.jpg`;
      await env.FILES.put(parentCropKey, await parentFile.arrayBuffer(), {
        httpMetadata: { contentType: parentFile.type || 'image/jpeg' },
      });
      createdKeys.push(parentCropKey);
    }

    const inserted = await env.DB.prepare(
      `INSERT INTO paper_candidates
         (paper_id, page_id, user_id, label, parent_label, sub_label, preview_stem,
          bbox, crop_r2_key, parent_crop_r2_key, suspected_wrong, wrong_evidence, continues_next)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        job.paper_id,
        pageId,
        job.user_id,
        label,
        parentLabel,
        subLabel,
        previewStem,
        JSON.stringify(bbox),
        key,
        parentCropKey,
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
          parent_label: parentLabel,
          sub_label: subLabel,
          preview_stem: previewStem,
          has_parent_image: Boolean(parentCropKey),
          parent_crop_r2_key: parentCropKey,
          bbox,
          suspected_wrong: Boolean(suspectedWrong),
          wrong_evidence: wrongEvidence,
          continues_next: Boolean(continuesNext),
        },
      },
      201,
    );
  } catch (err) {
    if (createdKeys.length > 0) {
      await env.FILES.delete(createdKeys).catch((e) => console.error('R2 rollback delete failed:', e));
    }
    throw err;
  }
};
