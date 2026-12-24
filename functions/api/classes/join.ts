import { error, json, readJson, requireUser, str, type Handler } from '../../../server/lib';

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  if (user.role === 'teacher') return error('仅学生可加入班级', 403);
  const body = (await readJson<{ invite_code?: string }>(request)) ?? {};
  const code = str(body.invite_code, 20).trim().toUpperCase();
  if (!code) return error('请输入 6 位班级邀请码');

  const cls = await env.DB.prepare(
    `SELECT c.id, c.name, c.grade, c.subject, c.invite_code,
            COALESCE(NULLIF(p.nickname, ''), u.username) AS teacher_name
     FROM classes c
     JOIN users u ON u.id = c.teacher_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE upper(c.invite_code) = ?`,
  )
    .bind(code)
    .first<{ id: number; name: string; grade: string; subject: string; invite_code: string; teacher_name: string }>();

  if (!cls) return error('邀请码无效，请向任课老师确认', 404);

  await env.DB.prepare('INSERT OR IGNORE INTO class_members (class_id, student_id) VALUES (?, ?)')
    .bind(cls.id, user.id)
    .run();

  return json({ joined: true, class_info: cls }, 200);
};
