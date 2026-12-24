import { error, json, readJson, requireTeacher, type Handler } from '../../../../server/lib';
import { guessKpIdFromText, type ParsedQuestionDraft } from '../../../../server/teacher';

/** 复用现有整卷切题结果（paper_imports + paper_candidates），转为教师作业审核草稿。 */
export const onRequestPost: Handler = async ({ request, env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可执行此操作', 403);

  const body = (await readJson<{ paper_id?: number }>(request)) ?? {};
  const paperId = Number(body.paper_id);
  if (!Number.isInteger(paperId) || paperId <= 0) return error('无效的试卷切题批次 ID');

  const paper = await env.DB.prepare('SELECT id, title, status FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, teacher.id)
    .first<{ id: number; title: string; status: string }>();
  if (!paper) return error('未找到该切题批次', 404);

  const { results } = await env.DB.prepare(
    `SELECT id, label, parent_label, sub_label, preview_stem, crop_r2_key
     FROM paper_candidates
     WHERE paper_id = ? AND user_id = ?
     ORDER BY page_id, id`,
  )
    .bind(paperId, teacher.id)
    .all<{
      id: number;
      label: string;
      parent_label: string;
      sub_label: string;
      preview_stem: string;
      crop_r2_key: string;
    }>();

  const questions: ParsedQuestionDraft[] = results.map((c, idx) => {
    const stem = c.preview_stem?.trim() || `（见原卷裁切图：${c.label || `第${idx + 1}题`}）`;
    return {
      seq_no: idx + 1,
      label: c.label || `第${idx + 1}题`,
      stem,
      answer: '',
      solution: '',
      hint: '结合题干与图像信息，先标出已知条件与定义域限制。',
      kp_id: guessKpIdFromText(stem),
      difficulty: 'medium',
      intent_note: '由整卷视觉切题自动导入',
      crop_r2_key: c.crop_r2_key,
    };
  });

  return json({
    title_suggestion: paper.title || `整卷导入作业 #${paper.id}`,
    paper_id: paper.id,
    questions,
  });
};
