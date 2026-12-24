import { validKnowledgePoints } from '../../../../../server/teacher';
import { error, json, readJson, requireTeacher, str, type Handler } from '../../../../../server/lib';
import type { GeneratedExamQuestion } from '../../../../../server/teacher';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

function parseExamRow(row: Record<string, unknown>) {
  let config = {};
  let questions: GeneratedExamQuestion[] = [];
  try {
    config = JSON.parse(String(row.config_json || '{}'));
  } catch {
    config = {};
  }
  try {
    questions = JSON.parse(String(row.questions_json || '[]'));
  } catch {
    questions = [];
  }
  return { ...row, config, questions };
}

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可查看试卷详情', 403);

  const id = idOf(params.id);
  const row = await env.DB.prepare(
    `SELECT e.*, c.name AS class_name, a.title AS source_assignment_title
     FROM generated_exams e
     LEFT JOIN classes c ON c.id = e.class_id
     LEFT JOIN assignments a ON a.id = e.source_assignment_id
     WHERE e.id = ? AND e.teacher_id = ?`,
  )
    .bind(id, teacher.id)
    .first<Record<string, unknown>>();
  if (!row) return error('未找到该试卷', 404);
  return json({ item: parseExamRow(row) });
};

export const onRequestPatch: Handler = async ({ request, env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可编辑试卷', 403);

  const id = idOf(params.id);
  const existing = await env.DB.prepare('SELECT id FROM generated_exams WHERE id = ? AND teacher_id = ?')
    .bind(id, teacher.id)
    .first<{ id: number }>();
  if (!existing) return error('未找到该试卷', 404);

  const body =
    (await readJson<{ title?: string; subtitle?: string; questions?: GeneratedExamQuestion[] }>(request)) ?? {};
  const sets: string[] = [];
  const args: string[] = [];

  if (typeof body.title === 'string' && body.title.trim()) {
    sets.push('title = ?');
    args.push(str(body.title, 120).trim());
  }
  if (typeof body.subtitle === 'string') {
    sets.push('subtitle = ?');
    args.push(str(body.subtitle, 240).trim());
  }
  if (Array.isArray(body.questions)) {
    const cleaned = body.questions
      .filter((q) => typeof q?.stem === 'string' && q.stem.trim())
      .map((q, idx) => ({
        seq_no: idx + 1,
        kp_id: q.kp_id && Number.isInteger(Number(q.kp_id)) ? Number(q.kp_id) : null,
        kp_label: str(q.kp_label, 60).trim(),
        difficulty: q.difficulty === 'basic' || q.difficulty === 'hard' ? q.difficulty : 'medium',
        intent_note: str(q.intent_note, 240).trim(),
        stem: str(q.stem, 4000).trim(),
        answer: str(q.answer, 2000).trim(),
        solution: str(q.solution, 4000).trim(),
      }));
    if (!cleaned.length || cleaned.length > 50 || cleaned.length !== body.questions.length) return error('请保留 1 至 50 道题，题干不能为空');
    if (!await validKnowledgePoints(env, body.questions)) return error('无效的知识点');
    sets.push('questions_json = ?');
    args.push(JSON.stringify(cleaned));
  }

  if (sets.length > 0) {
    sets.push("updated_at = datetime('now')");
    await env.DB.prepare(`UPDATE generated_exams SET ${sets.join(', ')} WHERE id = ? AND teacher_id = ?`)
      .bind(...args, id, teacher.id)
      .run();
  }

  const row = await env.DB.prepare('SELECT * FROM generated_exams WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return json({ item: row ? parseExamRow(row) : null });
};

export const onRequestDelete: Handler = async ({ env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可删除试卷', 403);

  const id = idOf(params.id);
  const res = await env.DB.prepare('DELETE FROM generated_exams WHERE id = ? AND teacher_id = ?')
    .bind(id, teacher.id)
    .run();
  if (!res.meta.changes) return error('未找到该试卷', 404);
  return json({ deleted: true });
};
