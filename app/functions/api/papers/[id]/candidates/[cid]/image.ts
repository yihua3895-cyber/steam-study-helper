import { error, requireUser, type Handler } from '../../../../../../server/lib';
import { imageResponse } from '../../../../../../server/images';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const paperId = idOf(params.id);
  const cid = idOf(params.cid);
  if (!Number.isInteger(paperId) || !Number.isInteger(cid)) return error('参数不正确', 400);

  const row = await env.DB.prepare(
    'SELECT id, crop_r2_key FROM paper_candidates WHERE id = ? AND paper_id = ? AND user_id = ?',
  )
    .bind(cid, paperId, user.id)
    .first<{ id: number; crop_r2_key: string }>();
  if (!row) return error('没有找到候选题图片', 404);

  return imageResponse(env, { id: row.id, r2_key: row.crop_r2_key, content_type: 'image/jpeg' });
};
