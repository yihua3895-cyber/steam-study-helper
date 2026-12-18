import { error, json, requireUser, type Env, type Handler } from '../../../server/lib';
import { imageResponse, type StoredImage } from '../../../server/images';

function ownImage(env: Env, userId: number, id: number) {
  return env.DB.prepare('SELECT id, r2_key, content_type FROM mistake_images WHERE id = ? AND user_id = ?')
    .bind(id, userId)
    .first<StoredImage>();
}

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const img = await ownImage(env, user.id, Number(params.id));
  return img ? imageResponse(env, img) : error('没有找到图片', 404);
};

export const onRequestDelete: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const img = await ownImage(env, user.id, Number(params.id));
  if (!img) return error('没有找到图片', 404);
  await env.FILES.delete(img.r2_key);
  await env.DB.prepare('DELETE FROM mistake_images WHERE id = ?').bind(img.id).run();
  return json({ ok: true });
};
