import { error, json, readJson, requireTeacher, str, type Handler } from '../../../../../server/lib';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可回复留言', 403);

  const id = idOf(params.id);
  const existing = await env.DB.prepare(
    'SELECT id, assignment_id, question_id FROM teacher_messages WHERE id = ? AND teacher_id = ?',
  )
    .bind(id, teacher.id)
    .first<{ id: number; assignment_id: number; question_id: number }>();
  if (!existing) return error('未找到该留言', 404);

  const body =
    (await readJson<{
      reply?: string;
      status?: 'replied' | 'class_review';
      batch_same_question?: boolean;
    }>(request)) ?? {};

  const status = body.status === 'class_review' ? 'class_review' : 'replied';
  const defaultReply =
    status === 'class_review'
      ? '老师已收到你的困惑，已将本题加入下次课的「课堂统一重点讲评清单」，课上会结合典型易错点详细拆解！'
      : '';
  const reply = str(body.reply, 3000).trim() || defaultReply;
  if (!reply) return error('请输入回复内容');

  let affected = 0;
  if (body.batch_same_question) {
    const res = await env.DB.prepare(
      `UPDATE teacher_messages
       SET status = ?, teacher_reply = ?, replied_at = datetime('now'), student_read_at = NULL, updated_at = datetime('now')
       WHERE teacher_id = ? AND question_id = ? AND (id = ? OR status = 'open')`,
    )
      .bind(status, reply, teacher.id, existing.question_id, existing.id)
      .run();
    affected = Number(res.meta.changes ?? 1);
  } else {
    const res = await env.DB.prepare(
      `UPDATE teacher_messages
       SET status = ?, teacher_reply = ?, replied_at = datetime('now'), student_read_at = NULL, updated_at = datetime('now')
       WHERE id = ? AND teacher_id = ?`,
    )
      .bind(status, reply, existing.id, teacher.id)
      .run();
    affected = Number(res.meta.changes ?? 1);
  }

  return json({ ok: true, status, reply, affected });
};
