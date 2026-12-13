import { json, type Handler } from '../../../server/lib';
import { claimNextJob, finishJob, jobView } from '../../../server/jobs';
import { findOwnMistake, listKnowledgePoints } from '../../../server/mistakes';
import type { PaperImportRow } from '../../../server/papers';

export const onRequestGet: Handler = async ({ env }) => {
  const job = await claimNextJob(env);
  if (!job) return json({ job: null });

  if (job.kind === 'segment') {
    if (!job.paper_id) {
      await finishJob(env, job.id, 'failed', '', '切题任务缺少关联的试卷批次');
      return json({ job: null });
    }
    const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
      .bind(job.paper_id, job.user_id)
      .first<PaperImportRow>();
    if (!paper) {
      await finishJob(env, job.id, 'failed', '', '试卷批次不存在或已被删除');
      return json({ job: null });
    }
    const { results: pages } = await env.DB.prepare(
      'SELECT id, page_no, content_type FROM paper_pages WHERE paper_id = ? AND user_id = ? ORDER BY page_no, id',
    )
      .bind(job.paper_id, job.user_id)
      .all<{ id: number; page_no: number; content_type: string }>();

    await env.DB.prepare(
      `UPDATE paper_imports SET status = 'segmenting', updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
    )
      .bind(job.paper_id, job.user_id)
      .run();

    return json({ job: { ...jobView(job), paper, pages } });
  }

  if (!job.mistake_id) {
    await finishJob(env, job.id, 'failed', '', '任务缺少关联的错题');
    return json({ job: null });
  }

  const mistake = await findOwnMistake(env, job.user_id, job.mistake_id);
  if (!mistake) {
    await finishJob(env, job.id, 'failed', '', '错题不存在或已被删除');
    return json({ job: null });
  }
  const knowledge_points =
    job.kind === 'transcribe' || job.kind === 'ocr' ? await listKnowledgePoints(env) : undefined;
  return json({ job: { ...jobView(job), mistake, knowledge_points } });
};
