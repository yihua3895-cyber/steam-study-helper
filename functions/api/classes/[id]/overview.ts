import { error, json, requireTeacher, type Handler } from '../../../../server/lib';
import { buildClassOverview } from '../../../../server/teacher';

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可查看班级学情总览', 403);

  const classId = Number(params.id);
  if (!Number.isInteger(classId) || classId <= 0) return error('无效的班级 ID');

  const overview = await buildClassOverview(env, teacher.id, classId);
  if (!overview) return error('未找到该班级', 404);
  return json(overview);
};
