import { error, json, requireTeacher, type Handler } from '../../../../server/lib';

export const onRequestGet: Handler = async ({ env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可查看试卷列表', 403);

  const { results } = await env.DB.prepare(
    `SELECT e.*, c.name AS class_name, a.title AS source_assignment_title
     FROM generated_exams e
     LEFT JOIN classes c ON c.id = e.class_id
     LEFT JOIN assignments a ON a.id = e.source_assignment_id
     WHERE e.teacher_id = ?
     ORDER BY e.created_at DESC, e.id DESC LIMIT 50`,
  )
    .bind(teacher.id)
    .all<Record<string, unknown>>();

  const items = results.map((r) => {
    let qCount = 0;
    try {
      const qs = JSON.parse(String(r.questions_json || '[]'));
      qCount = Array.isArray(qs) ? qs.length : 0;
    } catch {
      qCount = 0;
    }
    return { ...r, question_count: qCount };
  });

  return json({ items });
};
