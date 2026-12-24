import { error, json, readJson, requireUser, str, type Handler } from '../../../../../server/lib';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

/** 学生在 AI 没问明白时，一键带题干与 AI 对话上下文给老师留言。 */
export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const assignmentId = idOf(params.id);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) return error('无效的作业 ID');

  const assignment = await env.DB.prepare(
    `SELECT a.id, a.teacher_id
     FROM assignments a
     JOIN class_members cm ON cm.class_id = a.class_id AND cm.student_id = ?
     WHERE a.id = ? AND a.status = 'published'`,
  )
    .bind(user.id, assignmentId)
    .first<{ id: number; teacher_id: number }>();
  if (!assignment) return error('未找到该作业或无权限', 404);

  const body =
    (await readJson<{
      question_id?: number;
      student_note?: string;
      is_anonymous?: boolean;
      help_log_id?: number | null;
    }>(request)) ?? {};

  const questionId = Number(body.question_id);
  if (!Number.isInteger(questionId) || questionId <= 0) return error('请指定有效的题目');

  const q = await env.DB.prepare('SELECT id FROM assignment_questions WHERE id = ? AND assignment_id = ?')
    .bind(questionId, assignmentId)
    .first<{ id: number }>();
  if (!q) return error('未找到该题目', 404);

  const note = str(body.student_note, 1500).trim() || '这道题和 AI 聊完还是不太明白，希望老师指点一下关键步骤！';
  const isAnon = body.is_anonymous ? 1 : 0;

  let helpLogId = body.help_log_id && Number.isInteger(Number(body.help_log_id)) ? Number(body.help_log_id) : null;
  if (body.help_log_id != null && (!helpLogId || !await env.DB.prepare(
    'SELECT id FROM assignment_help_logs WHERE id = ? AND assignment_id = ? AND question_id = ? AND student_id = ?',
  ).bind(helpLogId, assignmentId, questionId, user.id).first())) return error('无效的求助记录', 400);
  if (!helpLogId) {
    const latestLog = await env.DB.prepare(
      `SELECT id FROM assignment_help_logs
       WHERE assignment_id = ? AND question_id = ? AND student_id = ?
       ORDER BY id DESC LIMIT 1`,
    )
      .bind(assignmentId, questionId, user.id)
      .first<{ id: number }>();
    if (latestLog) {
      helpLogId = latestLog.id;
    } else {
      const insLog = await env.DB.prepare(
        `INSERT INTO assignment_help_logs
         (assignment_id, question_id, student_id, action_type, channel, turn_count, summary)
         VALUES (?, ?, ?, 'guided_chat', 'direct', 1, ?)`,
      )
        .bind(assignmentId, questionId, user.id, `留言向老师求助：${note.slice(0, 30)}`)
        .run();
      helpLogId = Number(insLog.meta.last_row_id);
    }
  }

  const ins = await env.DB.prepare(
    `INSERT INTO teacher_messages
     (assignment_id, question_id, student_id, teacher_id, help_log_id, student_note, is_anonymous, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
  )
    .bind(assignmentId, questionId, user.id, assignment.teacher_id, helpLogId, note, isAnon)
    .run();

  const item = await env.DB.prepare('SELECT * FROM teacher_messages WHERE id = ?')
    .bind(Number(ins.meta.last_row_id))
    .first();

  return json({ item }, 201);
};

/** 学生将老师回复标记为已读。 */
export const onRequestPatch: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const assignmentId = idOf(params.id);
  const body = (await readJson<{ message_id?: number }>(request)) ?? {};
  if (!Number.isSafeInteger(assignmentId) || !await env.DB.prepare(
    `SELECT a.id FROM assignments a JOIN class_members cm ON cm.class_id = a.class_id
     WHERE a.id = ? AND cm.student_id = ? AND a.status = 'published'`,
  ).bind(assignmentId, user.id).first()) return error('未找到班级作业', 404);
  const msgId = Number(body.message_id);
  if (body.message_id != null && (!Number.isSafeInteger(msgId) || msgId <= 0)) return error('无效的留言');

  if (Number.isInteger(msgId) && msgId > 0) {
    await env.DB.prepare(
      `UPDATE teacher_messages SET student_read_at = datetime('now')
       WHERE id = ? AND assignment_id = ? AND student_id = ?`,
    )
      .bind(msgId, assignmentId, user.id)
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE teacher_messages SET student_read_at = datetime('now')
       WHERE assignment_id = ? AND student_id = ? AND status IN ('replied', 'class_review') AND student_read_at IS NULL`,
    )
      .bind(assignmentId, user.id)
      .run();
  }

  return json({ ok: true });
};
