import { error, json, readJson, requireUser, type Handler } from '../../../../server/lib';
import { findOwnJob, jobView } from '../../../../server/jobs';
import { paperView, type PaperImportRow } from '../../../../server/papers';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const paperId = idOf(params.id);
  const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, user.id)
    .first<PaperImportRow>();
  if (!paper) return error('没有找到这份录题导入记录', 404);

  // P1-1: 删除任何候选题或图片之前，先检查是否存在进行中的切题任务，防止旧 worker 继续写入已失效批次
  const activeJob = await env.DB.prepare(
    `SELECT id FROM ai_jobs
     WHERE user_id = ? AND paper_id = ? AND kind = 'segment' AND status IN ('pending', 'processing')
     LIMIT 1`,
  )
    .bind(user.id, paperId)
    .first<{ id: number }>();
  if (activeJob) {
    return error('当前批次正在切题中，请等待本轮完成后再重新切分', 409);
  }

  // P1-2: 已有候选题导入错题本时禁止原地重切，避免破坏已绑定候选状态或与导入并发冲突
  const importedCand = await env.DB.prepare(
    'SELECT id FROM paper_candidates WHERE paper_id = ? AND user_id = ? AND mistake_id IS NOT NULL LIMIT 1',
  )
    .bind(paperId, user.id)
    .first<{ id: number }>();
  if (importedCand) {
    return error('该批次已有候选题导入错题本，无法原地重切；如需按其他方式切分请重新拍照上传', 409);
  }

  const body = await readJson<{ split_subquestions?: unknown }>(request);
  const nextSplit =
    typeof body?.split_subquestions === 'boolean'
      ? body.split_subquestions
        ? 1
        : 0
      : paper.split_subquestions ?? 1;

  const { results: oldCrops } = await env.DB.prepare(
    'SELECT crop_r2_key, parent_crop_r2_key FROM paper_candidates WHERE paper_id = ? AND user_id = ?',
  )
    .bind(paperId, user.id)
    .all<{ crop_r2_key: string; parent_crop_r2_key: string | null }>();

  // P1-1: 将状态切换、删除旧候选题与创建新 segment 任务纳入同一原子事务；任一步失败全部回滚，不会卡在 uploaded
  let updRes;
  let jobInsRes;
  try {
    [updRes, , jobInsRes] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE paper_imports
         SET status = 'uploaded', split_subquestions = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?
           AND status IN ('awaiting_selection', 'failed', 'done')
           AND NOT EXISTS (
             SELECT 1 FROM ai_jobs
             WHERE user_id = ? AND paper_id = ? AND kind = 'segment' AND status IN ('pending', 'processing')
           )
           AND NOT EXISTS (
             SELECT 1 FROM paper_candidates
             WHERE paper_id = ? AND user_id = ? AND mistake_id IS NOT NULL
           )`,
      ).bind(nextSplit, paperId, user.id, user.id, paperId, paperId, user.id),
      env.DB.prepare(
        `DELETE FROM paper_candidates
         WHERE paper_id = ? AND user_id = ?
           AND EXISTS (SELECT 1 FROM paper_imports WHERE id = ? AND user_id = ? AND status = 'uploaded')`,
      ).bind(paperId, user.id, paperId, user.id),
      env.DB.prepare(
        `INSERT INTO ai_jobs (user_id, paper_id, kind, status)
         SELECT ?, ?, 'segment', 'pending'
         WHERE EXISTS (SELECT 1 FROM paper_imports WHERE id = ? AND user_id = ? AND status = 'uploaded')
           AND NOT EXISTS (
             SELECT 1 FROM ai_jobs
             WHERE user_id = ? AND paper_id = ? AND kind = 'segment' AND status IN ('pending', 'processing')
           )`,
      ).bind(user.id, paperId, paperId, user.id, user.id, paperId),
    ]);
  } catch (err) {
    return error(err instanceof Error ? `重新创建切题任务失败：${err.message}` : '重新创建切题任务失败', 500);
  }

  if (Number(updRes.meta.changes ?? 0) === 0 || Number(jobInsRes.meta.changes ?? 0) === 0) {
    return error('当前批次状态已变化，请刷新页面后重试', 409);
  }

  const allowedPrefix = `u${user.id}/papers/${paperId}/`;
  const keysToDelete = [
    ...new Set(
      oldCrops
        .flatMap((r) => [r.crop_r2_key, r.parent_crop_r2_key])
        .filter((k): k is string => typeof k === 'string' && k.startsWith(allowedPrefix)),
    ),
  ];
  for (let i = 0; i < keysToDelete.length; i += 100) {
    await env.FILES.delete(keysToDelete.slice(i, i + 100)).catch((e) => console.error('R2 delete failed:', e));
  }

  const job = await findOwnJob(env, user.id, Number(jobInsRes.meta.last_row_id));
  if (!job) return error('读取新建切题任务失败', 500);

  const updated = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, user.id)
    .first<PaperImportRow>();
  if (!updated) return error('读取更新后的批次记录失败', 500);

  return json({ paper: paperView(updated), job: jobView(job) });
};
