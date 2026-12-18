import { error, json, requireUser, str, type Handler } from '../../../server/lib';
import { jobView } from '../../../server/jobs';
import { createSegmentJob, type PaperImportRow } from '../../../server/papers';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 10 * 1024 * 1024;

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const { results } = await env.DB.prepare(
    'SELECT * FROM paper_imports WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50',
  )
    .bind(user.id)
    .all<PaperImportRow>();
  return json({ items: results });
};

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const form = await request.formData().catch(() => null);
  const files = (form?.getAll('files') ?? []).filter((f): f is File => typeof f !== 'string');
  if (files.length === 0) return error('请至少上传 1 页试卷照片');

  for (const f of files) {
    if (!ALLOWED.has(f.type)) return error('只支持 JPG、PNG、WebP 图片');
    if (f.size > MAX_BYTES) return error(`「${f.name || '图片'}」超过 10MB`);
  }

  const title = str(form?.get('title'), 120).trim();
  const inserted = await env.DB.prepare(
    `INSERT INTO paper_imports (user_id, title, status, page_count) VALUES (?, ?, 'uploaded', ?)`,
  )
    .bind(user.id, title, files.length)
    .run();
  const paperId = Number(inserted.meta.last_row_id);

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const pageNo = i + 1;
    const key = `u${user.id}/papers/${paperId}/p${pageNo}_${crypto.randomUUID()}`;
    await env.FILES.put(key, await f.arrayBuffer(), { httpMetadata: { contentType: f.type } });
    await env.DB.prepare(
      'INSERT INTO paper_pages (paper_id, user_id, page_no, r2_key, content_type) VALUES (?, ?, ?, ?, ?)',
    )
      .bind(paperId, user.id, pageNo, key, f.type)
      .run();
  }

  const created = await createSegmentJob(env, user.id, paperId);
  if (!created) return error('创建切题任务失败', 500);

  const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, user.id)
    .first<PaperImportRow>();

  return json({ paper, job: jobView(created.job) }, 201);
};
