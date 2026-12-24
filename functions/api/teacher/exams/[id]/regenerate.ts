import { error, json, readJson, requireTeacher, type Handler } from '../../../../../server/lib';
import { regenerateExamQuestion } from '../../../../../server/teacher';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可换题', 403);

  const examId = idOf(params.id);
  const body = (await readJson<{ seq_no?: number }>(request)) ?? {};
  const seqNo = Number(body.seq_no);
  if (!Number.isInteger(seqNo) || seqNo <= 0) return error('请指定有效的题号');

  const res = await regenerateExamQuestion(env, teacher.id, examId, seqNo);
  if (!res) return error('未找到该试卷或对应题号', 404);
  return json(res);
};
