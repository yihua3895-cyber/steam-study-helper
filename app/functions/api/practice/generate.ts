import { error, json, readJson, requireUser, type Handler } from '../../../server/lib';
import { findOwnJob, jobView } from '../../../server/jobs';
import { findOwnMistake } from '../../../server/mistakes';

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const body =
    (await readJson<{
      kind?: unknown;
      kp_id?: unknown;
      mistake_id?: unknown;
      variant_id?: unknown;
      tier?: unknown;
      variant_kind?: unknown;
    }>(request)) ?? {};

  const kind = body.kind === 'explain_variant' ? 'explain_variant' : 'generate_variant';

  if (kind === 'explain_variant') {
    const variantId = Number(body.variant_id);
    if (!Number.isInteger(variantId) || variantId <= 0) return error('variant_id 不正确');
    const variant = await env.DB.prepare(
      'SELECT id, kp_id FROM practice_variants WHERE id = ? AND (user_id IS NULL OR user_id = ?)',
    )
      .bind(variantId, user.id)
      .first<{ id: number; kp_id: number }>();
    if (!variant) return error('没有找到这道变式题', 404);

    const active = await env.DB.prepare(
      `SELECT id FROM ai_jobs
       WHERE user_id = ? AND variant_id = ? AND kind = 'explain_variant' AND status IN ('pending', 'processing')
       ORDER BY id DESC LIMIT 1`,
    )
      .bind(user.id, variantId)
      .first<{ id: number }>();
    if (active) {
      const existing = await findOwnJob(env, user.id, active.id);
      return json({ job: existing ? jobView(existing) : null, created: false });
    }

    const inserted = await env.DB.prepare(
      `INSERT INTO ai_jobs (user_id, kp_id, variant_id, kind, status) VALUES (?, ?, ?, 'explain_variant', 'pending')`,
    )
      .bind(user.id, variant.kp_id, variantId)
      .run();
    const job = await findOwnJob(env, user.id, Number(inserted.meta.last_row_id));
    return json({ job: job ? jobView(job) : null, created: true }, 201);
  }

  // generate_variant
  let kpId = Number(body.kp_id);
  let mistakeId: number | null = null;
  if (body.mistake_id != null) {
    const mid = Number(body.mistake_id);
    if (Number.isInteger(mid) && mid > 0) {
      const mistake = await findOwnMistake(env, user.id, mid);
      if (!mistake) return error('没有找到关联错题', 404);
      mistakeId = mistake.id;
      if (!Number.isInteger(kpId) || kpId <= 0) {
        kpId = mistake.knowledge_points[0]?.id ?? 0;
      }
    }
  }
  if (!Number.isInteger(kpId) || kpId <= 0) {
    return error('请先指定知识点（或先给错题关联知识点）');
  }

  const kp = await env.DB.prepare('SELECT id FROM knowledge_points WHERE id = ?').bind(kpId).first<{ id: number }>();
  if (!kp) return error('知识点不存在', 404);

  const tier = body.tier === 'deep' ? 'deep' : 'basic';
  const variantKind = body.variant_kind === 'followup' ? 'followup' : 'immediate';

  const active = await env.DB.prepare(
    `SELECT id FROM ai_jobs
     WHERE user_id = ? AND kp_id = ? AND kind = 'generate_variant' AND status IN ('pending', 'processing')
     ORDER BY id DESC LIMIT 1`,
  )
    .bind(user.id, kpId)
    .first<{ id: number }>();
  if (active) {
    const existing = await findOwnJob(env, user.id, active.id);
    return json({ job: existing ? jobView(existing) : null, created: false });
  }

  const reqMeta = JSON.stringify({ tier, variant_kind: variantKind });
  const inserted = await env.DB.prepare(
    `INSERT INTO ai_jobs (user_id, mistake_id, kp_id, kind, status, stage_log)
     VALUES (?, ?, ?, 'generate_variant', 'pending', ?)`,
  )
    .bind(user.id, mistakeId, kpId, reqMeta)
    .run();
  const job = await findOwnJob(env, user.id, Number(inserted.meta.last_row_id));
  return json({ job: job ? jobView(job) : null, created: true }, 201);
};
