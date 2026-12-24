import { error, requireUser, type Handler } from '../../../../../server/lib';
import { imageResponse } from '../../../../../server/images';

export const onRequestGet: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const assignmentId = Number(params.id);
  const questionId = Number(new URL(request.url).searchParams.get('question_id'));
  if (!Number.isSafeInteger(assignmentId) || !Number.isSafeInteger(questionId)) return error('无效的题目');
  const row = await env.DB.prepare(
    `SELECT q.id, q.crop_r2_key
     FROM assignment_questions q
     JOIN assignments a ON a.id = q.assignment_id
     JOIN class_members cm ON cm.class_id = a.class_id
     JOIN paper_candidates pc ON pc.paper_id = a.source_paper_id
       AND pc.user_id = a.teacher_id AND pc.crop_r2_key = q.crop_r2_key
     WHERE a.id = ? AND q.id = ? AND cm.student_id = ? AND a.status = 'published'`,
  ).bind(assignmentId, questionId, user.id).first<{ id: number; crop_r2_key: string }>();
  if (!row) return error('未找到题目图片', 404);
  return imageResponse(env, { id: row.id, r2_key: row.crop_r2_key, content_type: 'image/jpeg' });
};
