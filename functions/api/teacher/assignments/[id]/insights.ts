import { error, json, readJson, requireTeacher, type Handler } from '../../../../../server/lib';
import { generateAssignmentInsights } from '../../../../../server/teacher';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可生成学情诊断', 403);

  const assignmentId = idOf(params.id);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) return error('无效的作业 ID');

  const body = (await readJson<{ question_id?: number | null }>(request)) ?? {};
  const questionId =
    body.question_id && Number.isInteger(Number(body.question_id)) ? Number(body.question_id) : null;

  const res = await generateAssignmentInsights(env, teacher.id, assignmentId, questionId);
  if (!res) return error('未找到对应作业或题目', 404);
  return json(res);
};
