import { error, json, requireUser, type Handler } from '../../../../server/lib';
import { jobView } from '../../../../server/jobs';
import { createSegmentJob, type PaperImportRow } from '../../../../server/papers';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const paperId = idOf(params.id);
  const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, user.id)
    .first<PaperImportRow>();
  if (!paper) return error('没有找到这份试卷导入记录', 404);

  const { results: oldCrops } = await env.DB.prepare(
    'SELECT crop_r2_key FROM paper_candidates WHERE paper_id = ? AND user_id = ?',
  )
    .bind(paperId, user.id)
    .all<{ crop_r2_key: string }>();

  await env.DB.batch([
    env.DB.prepare('DELETE FROM paper_candidates WHERE paper_id = ? AND user_id = ?').bind(paperId, user.id),
    env.DB.prepare(
      `UPDATE paper_imports SET status = 'uploaded', updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
    ).bind(paperId, user.id),
  ]);

  if (oldCrops.length > 0) {
    await env.FILES.delete(oldCrops.map((r) => r.crop_r2_key)).catch((e) => console.error('R2 delete failed:', e));
  }

  const created = await createSegmentJob(env, user.id, paperId);
  if (!created) return error('重新创建切题任务失败', 500);

  const updated = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, user.id)
    .first<PaperImportRow>();

  return json({ paper: updated, job: jobView(created.job) });
};
