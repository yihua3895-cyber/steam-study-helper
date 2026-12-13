import { error, json, requireUser, type Handler } from '../../../../server/lib';
import { findOwnPaper } from '../../../../server/papers';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const detail = await findOwnPaper(env, user.id, idOf(params.id));
  return detail ? json(detail) : error('没有找到这份试卷导入记录', 404);
};
