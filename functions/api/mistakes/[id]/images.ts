import { error, json, requireUser, type Handler } from '../../../../server/lib';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PER_MISTAKE = 6;

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const mistakeId = Number(params.id);
  const owned = await env.DB.prepare('SELECT 1 FROM mistakes WHERE id = ? AND user_id = ?').bind(mistakeId, user.id).first();
  if (!owned) return error('没有找到这道错题', 404);

  const form = await request.formData().catch(() => null);
  const files = (form?.getAll('files') ?? []).filter((f): f is File => typeof f !== 'string');
  if (files.length === 0) return error('没有收到图片');

  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM mistake_images WHERE mistake_id = ?')
    .bind(mistakeId)
    .first<{ n: number }>();
  if ((count?.n ?? 0) + files.length > MAX_PER_MISTAKE) return error(`每道错题最多 ${MAX_PER_MISTAKE} 张图片`);

  for (const f of files) {
    if (!ALLOWED.has(f.type)) return error('只支持 JPG、PNG、WebP 图片');
    if (f.size > MAX_BYTES) return error('单张图片不能超过 5MB');
  }

  const ids: number[] = [];
  for (const f of files) {
    const key = `u${user.id}/${crypto.randomUUID()}`;
    await env.FILES.put(key, await f.arrayBuffer(), { httpMetadata: { contentType: f.type } });
    const res = await env.DB.prepare('INSERT INTO mistake_images (mistake_id, user_id, r2_key, content_type) VALUES (?, ?, ?, ?)')
      .bind(mistakeId, user.id, key, f.type)
      .run();
    ids.push(res.meta.last_row_id);
  }
  return json({ image_ids: ids }, 201);
};
