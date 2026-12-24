import { error, json, readJson, requireTeacher, requireUser, str, type Handler } from '../../../server/lib';
import { generateInviteCode } from '../../../server/teacher';

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const teacher = await requireTeacher(env, data);

  if (teacher) {
    const { results } = await env.DB.prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM class_members cm WHERE cm.class_id = c.id) AS student_count,
              (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id) AS assignment_count,
              (SELECT COUNT(*) FROM teacher_messages tm
               JOIN assignments a ON a.id = tm.assignment_id
               WHERE a.class_id = c.id AND tm.status = 'open') AS open_messages
       FROM classes c
       WHERE c.teacher_id = ?
       ORDER BY c.created_at DESC, c.id DESC`,
    )
      .bind(teacher.id)
      .all();
    return json({ items: results });
  }

  const { results } = await env.DB.prepare(
    `SELECT c.id, c.name, c.grade, c.subject, c.invite_code, cm.joined_at,
            COALESCE(NULLIF(p.nickname, ''), u.username) AS teacher_name,
            (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.status = 'published') AS assignment_count
     FROM class_members cm
     JOIN classes c ON c.id = cm.class_id
     JOIN users u ON u.id = c.teacher_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE cm.student_id = ?
     ORDER BY cm.joined_at DESC`,
  )
    .bind(user.id)
    .all();
  return json({ items: results });
};

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可创建班级', 403);

  const body = (await readJson<{ name?: string; grade?: string; subject?: string }>(request)) ?? {};
  const name = str(body.name, 60).trim();
  const grade = str(body.grade, 30).trim() || '高一';
  const subject = str(body.subject, 60).trim() || '数学（沪教版·必修第一册）';
  if (!name) return error('请输入班级名称');

  let inviteCode = generateInviteCode();
  for (let i = 0; i < 5; i++) {
    const exists = await env.DB.prepare('SELECT 1 FROM classes WHERE invite_code = ?').bind(inviteCode).first();
    if (!exists) break;
    inviteCode = generateInviteCode();
  }

  const ins = await env.DB.prepare(
    'INSERT INTO classes (teacher_id, name, grade, subject, invite_code) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(teacher.id, name, grade, subject, inviteCode)
    .run();
  const id = Number(ins.meta.last_row_id);
  const item = await env.DB.prepare('SELECT * FROM classes WHERE id = ?').bind(id).first();
  return json({ item: { ...item, student_count: 0, assignment_count: 0, open_messages: 0 } }, 201);
};
