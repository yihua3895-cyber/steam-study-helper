import { json, requireUser, type Handler } from '../../server/lib';

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const [byStatus, topKps] = await env.DB.batch([
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM mistakes WHERE user_id = ? GROUP BY status').bind(user.id),
    env.DB.prepare(
      `SELECT k.id, k.chapter, k.name, COUNT(*) AS n FROM mistake_kps mk
       JOIN mistakes m ON m.id = mk.mistake_id JOIN knowledge_points k ON k.id = mk.kp_id
       WHERE m.user_id = ? GROUP BY k.id ORDER BY n DESC, k.id LIMIT 5`,
    ).bind(user.id),
  ]);
  const counts: Record<string, number> = { todo: 0, corrected: 0, review: 0 };
  for (const r of byStatus.results as { status: string; n: number }[]) counts[r.status] = r.n;
  const total = counts.todo + counts.corrected + counts.review;
  return json({ total, counts, topKnowledgePoints: topKps.results });
};
