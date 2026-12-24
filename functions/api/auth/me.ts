import { json, requireUser, type Handler, type UserRole } from '../../../server/lib';

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const [profile, userRow] = await Promise.all([
    env.DB.prepare('SELECT nickname FROM profiles WHERE user_id = ?').bind(user.id).first<{ nickname: string }>(),
    env.DB.prepare('SELECT role FROM users WHERE id = ?').bind(user.id).first<{ role: UserRole }>(),
  ]);
  const role: UserRole = userRow?.role === 'teacher' ? 'teacher' : 'student';

  let unreadCount = 0;
  try {
    if (role === 'teacher') {
      const row = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM teacher_messages WHERE teacher_id = ? AND status = 'open'`,
      )
        .bind(user.id)
        .first<{ n: number }>();
      unreadCount = Number(row?.n ?? 0);
    } else {
      const row = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM teacher_messages
         WHERE student_id = ? AND assignment_id IN (
           SELECT a.id FROM assignments a JOIN class_members cm ON cm.class_id = a.class_id
           WHERE cm.student_id = teacher_messages.student_id AND a.status = 'published'
         ) AND status IN ('replied', 'class_review') AND student_read_at IS NULL`,
      )
        .bind(user.id)
        .first<{ n: number }>();
      unreadCount = Number(row?.n ?? 0);
    }
  } catch {
    unreadCount = 0;
  }

  return json({
    user: {
      id: user.id,
      username: user.username,
      role,
      nickname: profile?.nickname || user.username,
      unread_messages: unreadCount,
    },
  });
};
