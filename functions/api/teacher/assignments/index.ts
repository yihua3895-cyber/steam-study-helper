import { validKnowledgePoints } from '../../../../server/teacher';
import { error, json, readJson, requireTeacher, str, type Handler } from '../../../../server/lib';
import type { AiMode, Difficulty, SourceFormat } from '../../../../server/teacher';

const VALID_AI_MODES = new Set<AiMode>(['guided', 'open']);
const VALID_FORMATS = new Set<SourceFormat>(['manual', 'image', 'docx', 'pdf', 'text', 'exam']);
const VALID_DIFF = new Set<Difficulty>(['basic', 'medium', 'hard']);

export const onRequestGet: Handler = async ({ request, env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可访问作业管理', 403);

  const url = new URL(request.url);
  const classId = Number(url.searchParams.get('class_id'));
  const where = ['a.teacher_id = ?'];
  const args: (string | number)[] = [teacher.id];
  if (Number.isInteger(classId) && classId > 0) {
    where.push('a.class_id = ?');
    args.push(classId);
  }

  const { results } = await env.DB.prepare(
    `SELECT a.*, c.name AS class_name,
            (SELECT COUNT(*) FROM class_members cm WHERE cm.class_id = a.class_id) AS class_student_count,
            (SELECT COUNT(*) FROM assignment_questions aq WHERE aq.assignment_id = a.id) AS question_count,
            (SELECT COUNT(DISTINCT l.student_id) FROM assignment_help_logs l WHERE l.assignment_id = a.id) AS helped_students,
            (SELECT COUNT(*) FROM assignment_help_logs l WHERE l.assignment_id = a.id) AS help_events,
            (SELECT COUNT(*) FROM teacher_messages tm WHERE tm.assignment_id = a.id AND tm.status = 'open') AS open_messages
     FROM assignments a
     JOIN classes c ON c.id = a.class_id
     WHERE ${where.join(' AND ')}
     ORDER BY a.created_at DESC, a.id DESC LIMIT 80`,
  )
    .bind(...args)
    .all();

  return json({ items: results });
};

interface QuestionInput {
  label?: string;
  stem?: string;
  answer?: string;
  solution?: string;
  hint?: string;
  kp_id?: number | null;
  difficulty?: string;
  crop_r2_key?: string | null;
  source_variant_id?: number | null;
  intent_note?: string;
}

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可发布作业', 403);

  const body =
    (await readJson<{
      class_id?: number;
      title?: string;
      description?: string;
      ai_mode?: string;
      allow_full_solution?: boolean;
      source_format?: string;
      source_filename?: string;
      source_paper_id?: number | null;
      due_at?: string | null;
      questions?: QuestionInput[];
    }>(request)) ?? {};

  const classId = Number(body.class_id);
  if (!Number.isInteger(classId) || classId <= 0) return error('请选择发布班级');

  const cls = await env.DB.prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?')
    .bind(classId, teacher.id)
    .first<{ id: number }>();
  if (!cls) return error('班级不存在或无权限', 404);

  const title = str(body.title, 120).trim();
  if (!title) return error('请填写作业标题');

  const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
  const validQuestions = rawQuestions
    .filter((q) => typeof q?.stem === 'string' && q.stem.trim().length > 0)
    .slice(0, 50);
  if (validQuestions.length === 0) return error('请至少添加 1 道有效题目');

  const aiMode: AiMode = VALID_AI_MODES.has(body.ai_mode as AiMode) ? (body.ai_mode as AiMode) : 'guided';
  const allowFull = body.allow_full_solution === false ? 0 : 1;
  const sourceFormat: SourceFormat = VALID_FORMATS.has(body.source_format as SourceFormat)
    ? (body.source_format as SourceFormat)
    : 'manual';
  const sourceFilename = str(body.source_filename, 160).trim();
  const sourcePaperId =
    body.source_paper_id && Number.isInteger(Number(body.source_paper_id)) ? Number(body.source_paper_id) : null;
  if (body.source_paper_id != null && (!sourcePaperId || !await env.DB.prepare(
    'SELECT id FROM paper_imports WHERE id = ? AND user_id = ?',
  ).bind(sourcePaperId, teacher.id).first())) return error('无权引用该试卷', 404);
  if (!await validKnowledgePoints(env, validQuestions)) return error('无效的知识点');
  const variants = validQuestions.flatMap(q => q.source_variant_id == null ? [] : [Number(q.source_variant_id)]);
  if (variants.length) {
    const allowed = await env.DB.prepare('SELECT id FROM practice_variants WHERE user_id IS NULL').all<{ id: number }>();
    const ids = new Set(allowed.results.map(v => v.id));
    if (variants.some(id => !ids.has(id))) return error('无效的题库来源');
  }
  const crops = validQuestions.flatMap(q => q.crop_r2_key ? [q.crop_r2_key] : []);
  if (crops.length) {
    const allowed = await env.DB.prepare('SELECT crop_r2_key FROM paper_candidates WHERE paper_id = ? AND user_id = ?')
      .bind(sourcePaperId, teacher.id).all<{ crop_r2_key: string }>();
    const keys = new Set(allowed.results.map(c => c.crop_r2_key));
    if (crops.some(key => !keys.has(key))) return error('无效的切题图片');
  }
  const dueAt = typeof body.due_at === 'string' && body.due_at.trim() ? body.due_at.trim().slice(0, 40) : null;

  const ins = await env.DB.prepare(
    `INSERT INTO assignments
     (class_id, teacher_id, title, description, ai_mode, allow_full_solution, source_format, source_filename, source_paper_id, status, due_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`,
  )
    .bind(
      classId,
      teacher.id,
      title,
      str(body.description, 1000).trim(),
      aiMode,
      allowFull,
      sourceFormat,
      sourceFilename,
      sourcePaperId,
      dueAt,
    )
    .run();
  const assignmentId = Number(ins.meta.last_row_id);

  const stmts = validQuestions.map((q, idx) => {
    const seqNo = idx + 1;
    const kpNum = q.kp_id ? Number(q.kp_id) : null;
    const kpId = kpNum && Number.isInteger(kpNum) && kpNum > 0 ? kpNum : null;
    const diff: Difficulty = VALID_DIFF.has(q.difficulty as Difficulty) ? (q.difficulty as Difficulty) : 'medium';
    const variantId =
      q.source_variant_id && Number.isInteger(Number(q.source_variant_id)) ? Number(q.source_variant_id) : null;
    return env.DB.prepare(
      `INSERT INTO assignment_questions
       (assignment_id, seq_no, label, stem, answer, solution, hint, kp_id, difficulty, crop_r2_key, source_variant_id, intent_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      assignmentId,
      seqNo,
      str(q.label, 30).trim() || `第${seqNo}题`,
      str(q.stem, 5000).trim(),
      str(q.answer, 2000).trim(),
      str(q.solution, 5000).trim(),
      str(q.hint, 800).trim(),
      kpId,
      diff,
      typeof q.crop_r2_key === 'string' && q.crop_r2_key.trim() ? q.crop_r2_key.trim() : null,
      variantId,
      str(q.intent_note, 240).trim(),
    );
  });

  if (stmts.length > 0) await env.DB.batch(stmts);

  const item = await env.DB.prepare('SELECT * FROM assignments WHERE id = ?').bind(assignmentId).first();
  return json({ item, question_count: validQuestions.length }, 201);
};
