import { json, requireUser, type Handler } from '../../../../server/lib';

export const onRequestGet: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const kpId = Number(new URL(request.url).searchParams.get('kp_id'));

  const sql =
    Number.isInteger(kpId) && kpId > 0
      ? `SELECT v.id, v.kp_id, k.chapter, k.name AS kp_name, v.source_mistake_id,
                v.variant_kind, v.tier, v.title, v.stem, v.origin,
                CASE WHEN trim(v.explain_json) != '' THEN 1 ELSE 0 END AS has_video, v.created_at
         FROM practice_variants v
         JOIN knowledge_points k ON k.id = v.kp_id
         WHERE v.kp_id = ? AND (v.user_id IS NULL OR v.user_id = ?)
         ORDER BY CASE v.origin WHEN 'ai' THEN 0 ELSE 1 END, v.id`
      : `SELECT v.id, v.kp_id, k.chapter, k.name AS kp_name, v.source_mistake_id,
                v.variant_kind, v.tier, v.title, v.stem, v.origin,
                CASE WHEN trim(v.explain_json) != '' THEN 1 ELSE 0 END AS has_video, v.created_at
         FROM practice_variants v
         JOIN knowledge_points k ON k.id = v.kp_id
         WHERE v.user_id IS NULL OR v.user_id = ?
         ORDER BY CASE v.origin WHEN 'ai' THEN 0 ELSE 1 END, v.kp_id, v.id LIMIT 100`;

  const stmt =
    Number.isInteger(kpId) && kpId > 0 ? env.DB.prepare(sql).bind(kpId, user.id) : env.DB.prepare(sql).bind(user.id);
  const { results } = await stmt.all<{
    id: number;
    kp_id: number;
    chapter: string;
    kp_name: string;
    source_mistake_id: number | null;
    variant_kind: 'immediate' | 'followup';
    tier: 'basic' | 'deep';
    title: string;
    stem: string;
    origin: 'preset' | 'ai';
    has_video: number;
    created_at: string;
  }>();

  return json({
    items: results.map((r) => ({ ...r, has_video: Boolean(r.has_video) })),
  });
};
