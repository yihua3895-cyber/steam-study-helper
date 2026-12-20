import { json, requireUser, type Handler } from '../../../../server/lib';

export const onRequestGet: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const url = new URL(request.url);
  const kpId = Number(url.searchParams.get('kp_id'));
  const tier = url.searchParams.get('tier');
  const origin = url.searchParams.get('origin');

  const pageRaw = Number(url.searchParams.get('page'));
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limitRaw = Number(url.searchParams.get('limit'));
  const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(200, limitRaw) : 50;
  const offset = (page - 1) * limit;

  const where: string[] = ['(v.user_id IS NULL OR v.user_id = ?)'];
  const filterArgs: (string | number)[] = [user.id];

  if (Number.isInteger(kpId) && kpId > 0) {
    where.push('v.kp_id = ?');
    filterArgs.push(kpId);
  }
  if (tier === 'basic' || tier === 'deep') {
    where.push('v.tier = ?');
    filterArgs.push(tier);
  }
  if (origin === 'preset' || origin === 'ai') {
    where.push('v.origin = ?');
    filterArgs.push(origin);
  }

  const whereSql = where.join(' AND ');
  const [countRow, listRes] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM practice_variants v WHERE ${whereSql}`)
      .bind(...filterArgs)
      .first<{ total: number }>(),
    env.DB.prepare(
      `SELECT v.id, v.kp_id, k.chapter, k.name AS kp_name, v.source_mistake_id,
              v.variant_kind, v.tier, v.title, v.stem, v.origin,
              CASE WHEN trim(COALESCE(NULLIF(vue.explain_json, ''), v.explain_json)) != '' THEN 1 ELSE 0 END AS has_video,
              v.created_at
       FROM practice_variants v
       JOIN knowledge_points k ON k.id = v.kp_id
       LEFT JOIN variant_user_explains vue ON vue.variant_id = v.id AND vue.user_id = ?
       WHERE ${whereSql}
       ORDER BY CASE v.origin WHEN 'ai' THEN 0 ELSE 1 END, v.kp_id ASC, v.id ASC
       LIMIT ? OFFSET ?`,
    )
      .bind(user.id, ...filterArgs, limit, offset)
      .all<{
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
      }>(),
  ]);

  const total = Number(countRow?.total ?? 0);
  const items = listRes.results.map((r) => ({ ...r, has_video: Boolean(r.has_video) }));

  return json({
    items,
    total,
    page,
    limit,
    has_more: offset + items.length < total,
  });
};
