import { error, type Env } from './lib';

export interface StoredImage {
  id: number;
  r2_key: string;
  content_type: string;
}

/** 从 R2 返回图片；不缓存，避免同一台电脑换账号后读到别人的图片。 */
export async function imageResponse(env: Env, image: StoredImage): Promise<Response> {
  const obj = await env.FILES.get(image.r2_key);
  if (!obj) return error('没有找到图片', 404);
  return new Response(obj.body, {
    headers: {
      'content-type': image.content_type,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
