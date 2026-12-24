import { error, json, readJson, requireTeacher, str, type Handler } from '../../../../../server/lib';
import type { GeneratedExamQuestion } from '../../../../../server/teacher';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

/** 将一键生成的巩固卷直接发布为班级新作业，形成「诊断 → 出卷 → 补漏再测」闭环。 */
export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可发布作业', 403);

  const examId = idOf(params.id);
  const exam = await env.DB.prepare('SELECT * FROM generated_exams WHERE id = ? AND teacher_id = ?')
    .bind(examId, teacher.id)
    .first<{ id: number; class_id: number | null; title: string; subtitle: string; questions_json: string }>();
  if (!exam) return error('未找到该试卷', 404);

  const body =
    (await readJson<{ class_id?: number; ai_mode?: 'guided' | 'open'; allow_full_solution?: boolean }>(request)) ?? {};
  const classId = Number(body.class_id || exam.class_id);
  if (!Number.isInteger(classId) || classId <= 0) return error('请选择要发布的班级');

  const cls = await env.DB.prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?')
    .bind(classId, teacher.id)
    .first<{ id: number }>();
  if (!cls) return error('班级不存在或无权限', 404);

  let questions: GeneratedExamQuestion[] = [];
  try {
    questions = JSON.parse(exam.questions_json || '[]') as GeneratedExamQuestion[];
  } catch {
    questions = [];
  }
  if (questions.length === 0) return error('试卷中暂无有效题目');

  const aiMode = body.ai_mode === 'open' ? 'open' : 'guided';
  const allowFull = body.allow_full_solution === false ? 0 : 1;

  const ins = await env.DB.prepare(
    `INSERT INTO assignments
     (class_id, teacher_id, title, description, ai_mode, allow_full_solution, source_format, source_filename, status, due_at)
     VALUES (?, ?, ?, ?, ?, ?, 'exam', ?, 'published', datetime('now', '+2 days'))`,
  )
    .bind(
      classId,
      teacher.id,
      str(exam.title, 120),
      str(exam.subtitle, 600) || '由一键补漏出卷直接发布，请重点攻克此前薄弱环节。',
      aiMode,
      allowFull,
      `exam_${exam.id}`,
    )
    .run();
  const assignmentId = Number(ins.meta.last_row_id);

  const stmts = questions.map((q, idx) =>
    env.DB.prepare(
      `INSERT INTO assignment_questions
       (assignment_id, seq_no, label, stem, answer, solution, hint, kp_id, difficulty, intent_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      assignmentId,
      idx + 1,
      `第${idx + 1}题`,
      q.stem,
      q.answer || '',
      q.solution || '',
      q.intent_note ? `提示：本题重点考察「${q.intent_note}」，先核对定义域与临界条件。` : '',
      q.kp_id ?? null,
      q.difficulty || 'medium',
      q.intent_note || '',
    ),
  );
  await env.DB.batch(stmts);

  await env.DB.prepare(
    `UPDATE generated_exams SET published_assignment_id = ?, updated_at = datetime('now') WHERE id = ?`,
  )
    .bind(assignmentId, exam.id)
    .run();

  return json({ published: true, assignment_id: assignmentId }, 201);
};
