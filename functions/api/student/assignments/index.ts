import { json, requireUser, type Handler } from '../../../../server/lib';

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);

  const [classesRes, assignmentsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT c.id, c.name, c.grade, c.subject, c.invite_code, cm.joined_at,
              COALESCE(NULLIF(p.nickname, ''), u.username) AS teacher_name
       FROM class_members cm
       JOIN classes c ON c.id = cm.class_id
       JOIN users u ON u.id = c.teacher_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE cm.student_id = ?
       ORDER BY cm.joined_at DESC`,
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      `SELECT a.id, a.class_id, a.title, a.description, a.ai_mode, a.allow_full_solution,
              a.source_format, a.source_filename, a.status, a.due_at, a.created_at,
              c.name AS class_name,
              COALESCE(NULLIF(p.nickname, ''), u.username) AS teacher_name,
              (SELECT COUNT(*) FROM assignment_questions aq WHERE aq.assignment_id = a.id) AS question_count,
              (SELECT COUNT(DISTINCT l.question_id) FROM assignment_help_logs l
               WHERE l.assignment_id = a.id AND l.student_id = ?) AS my_helped_questions,
              (SELECT COUNT(*) FROM teacher_messages tm
               WHERE tm.assignment_id = a.id AND tm.student_id = ?
                 AND tm.status IN ('replied', 'class_review') AND tm.student_read_at IS NULL) AS unread_replies
       FROM assignments a
       JOIN class_members cm ON cm.class_id = a.class_id AND cm.student_id = ?
       JOIN classes c ON c.id = a.class_id
       JOIN users u ON u.id = a.teacher_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE a.status = 'published'
       ORDER BY a.created_at DESC, a.id DESC LIMIT 60`,
    )
      .bind(user.id, user.id, user.id)
      .all(),
  ]);

  return json({
    classes: classesRes.results,
    items: assignmentsRes.results,
  });
};
