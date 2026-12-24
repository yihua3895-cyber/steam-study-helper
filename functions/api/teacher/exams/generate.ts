import { error, json, readJson, requireTeacher, type Handler } from '../../../../server/lib';
import { generateExamPaper } from '../../../../server/teacher';

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可一键出卷', 403);

  const body =
    (await readJson<{
      class_id?: number | null;
      source_assignment_id?: number | null;
      kp_ids?: number[];
      question_count?: number;
      difficulty?: 'basic' | 'balanced' | 'challenge';
      include_original?: boolean;
      title?: string;
    }>(request)) ?? {};

  if (body.class_id != null && (!Number.isSafeInteger(body.class_id) ||
      !await env.DB.prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?')
        .bind(body.class_id, teacher.id).first())) return error('未找到班级', 404);
  if (body.source_assignment_id != null) {
    if (!Number.isSafeInteger(body.source_assignment_id)) return error('无效的作业 ID');
    const source = await env.DB.prepare('SELECT class_id FROM assignments WHERE id = ? AND teacher_id = ?')
      .bind(body.source_assignment_id, teacher.id).first<{ class_id: number }>();
    if (!source || (body.class_id != null && source.class_id !== body.class_id)) return error('未找到对应作业', 404);
  }
  const result = await generateExamPaper(env, teacher.id, body);
  return json(result, 201);
};
