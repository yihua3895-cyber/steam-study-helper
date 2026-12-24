import { error, json, requireTeacher, type Handler } from '../../../../server/lib';

export const onRequestGet: Handler = async ({ request, env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可查看学生留言箱', 403);

  const url = new URL(request.url);
  const status = url.searchParams.get('status') || '';
  const assignmentId = Number(url.searchParams.get('assignment_id'));

  const where = ['tm.teacher_id = ?'];
  const args: (string | number)[] = [teacher.id];
  if (status === 'open' || status === 'replied' || status === 'class_review') {
    where.push('tm.status = ?');
    args.push(status);
  }
  if (Number.isInteger(assignmentId) && assignmentId > 0) {
    where.push('tm.assignment_id = ?');
    args.push(assignmentId);
  }

  const [listRes, countRes] = await Promise.all([
    env.DB.prepare(
      `SELECT tm.*,
              a.title AS assignment_title,
              c.name AS class_name,
              aq.label AS question_label,
              aq.stem AS question_stem,
              aq.answer AS question_answer,
              aq.solution AS question_solution,
              k.section_code,
              k.section_name,
              k.name AS kp_name,
              COALESCE(NULLIF(p.nickname, ''), u.username) AS student_name
       FROM teacher_messages tm
       JOIN assignments a ON a.id = tm.assignment_id
       JOIN classes c ON c.id = a.class_id
       JOIN assignment_questions aq ON aq.id = tm.question_id
       LEFT JOIN knowledge_points k ON k.id = aq.kp_id
       JOIN users u ON u.id = tm.student_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE ${where.join(' AND ')}
       ORDER BY CASE tm.status WHEN 'open' THEN 0 WHEN 'class_review' THEN 1 ELSE 2 END, tm.created_at DESC
       LIMIT 100`,
    )
      .bind(...args)
      .all<Record<string, unknown>>(),
    env.DB.prepare(
      `SELECT status, COUNT(*) AS n FROM teacher_messages WHERE teacher_id = ? GROUP BY status`,
    )
      .bind(teacher.id)
      .all<{ status: string; n: number }>(),
  ]);

  const helpLogIds = [
    ...new Set(
      listRes.results
        .map((r) => Number(r.help_log_id))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];

  const chatByLog = new Map<number, { role: string; content: string; created_at: string }[]>();
  if (helpLogIds.length > 0) {
    const marks = helpLogIds.map(() => '?').join(',');
    const chats = await env.DB.prepare(
      `SELECT help_log_id, role, content, created_at FROM assignment_help_messages
       WHERE help_log_id IN (${marks}) ORDER BY id`,
    )
      .bind(...helpLogIds)
      .all<{ help_log_id: number; role: string; content: string; created_at: string }>();
    for (const m of chats.results) {
      const arr = chatByLog.get(m.help_log_id) || [];
      arr.push({ role: m.role, content: m.content, created_at: m.created_at });
      chatByLog.set(m.help_log_id, arr);
    }
  }

  const counts = { open: 0, replied: 0, class_review: 0, total: 0 };
  for (const r of countRes.results) {
    const n = Number(r.n ?? 0);
    if (r.status === 'open') counts.open = n;
    else if (r.status === 'replied') counts.replied = n;
    else if (r.status === 'class_review') counts.class_review = n;
    counts.total += n;
  }

  const items = listRes.results.map((r) => ({
    ...r,
    ...(r.is_anonymous ? { student_id: null, student_name: null, help_log_id: null } : {}),
    display_student: Number(r.is_anonymous) === 1 ? '匿名同学' : r.student_name,
    ai_chat_history: r.help_log_id ? chatByLog.get(Number(r.help_log_id)) || [] : [],
  }));

  return json({ items, counts });
};
