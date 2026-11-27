import { error, json, requireUser, type Env, type Handler } from '../../../server/lib';

function ownImage(env: Env, userId: number, id: number) {
  return env.DB.prepare('SELECT id, r2_key, content_type FROM mistake_images WHERE id = ? AND user_id = ?')
    .bind(id, userId)
    .first<{ id: number; r2_key: string; content_type: string }>();
}

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const img = await ownImage(env, user.id, Number(params.id));
  if (!img) return error('没有找到图片', 404);
  const obj = await env.FILES.get(img.r2_key);
  if (!obj) return error('没有找到图片', 404);
  return new Response(obj.body, {
    headers: {
      'content-type': img.content_type,
      // 不缓存：同一台电脑换账号登录后，浏览器缓存不能把别人的图片给出去
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
};

export const onRequestDelete: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const img = await ownImage(env, user.id, Number(params.id));
  if (!img) return error('没有找到图片', 404);
  await env.FILES.delete(img.r2_key);
  await env.DB.prepare('DELETE FROM mistake_images WHERE id = ?').bind(img.id).run();
  return json({ ok: true });
};
