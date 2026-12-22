import { error, json, requireUser, str, type Handler } from '../../../server/lib';
import { jobView } from '../../../server/jobs';
import { createSegmentJob, paperView, parseErrorCausesJson, type PaperImportRow } from '../../../server/papers';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 10 * 1024 * 1024;

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const { results } = await env.DB.prepare(
    'SELECT * FROM paper_imports WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50',
  )
    .bind(user.id)
    .all<PaperImportRow>();
  return json({ items: results.map(paperView) });
};

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const form = await request.formData().catch(() => null);
  const files = (form?.getAll('files') ?? []).filter((f): f is File => typeof f !== 'string');
  if (files.length === 0) return error('请至少上传 1 张题目或试卷照片');

  for (const f of files) {
    if (!ALLOWED.has(f.type)) return error('只支持 JPG、PNG、WebP 图片');
    if (f.size > MAX_BYTES) return error(`「${f.name || '图片'}」超过 10MB`);
  }

  const title = str(form?.get('title'), 120).trim();
  const rawSplit = form?.get('split_subquestions');
  const splitSubquestions =
    typeof rawSplit === 'string' && (rawSplit === '0' || rawSplit.toLowerCase() === 'false') ? 0 : 1;
  const rawCauses = typeof form?.get('error_causes') === 'string' ? (form?.get('error_causes') as string) : '[]';
  const defaultCauses = parseErrorCausesJson(rawCauses);
  const defaultNote = str(form?.get('error_note'), 1000).trim();

  const inserted = await env.DB.prepare(
    `INSERT INTO paper_imports (user_id, title, status, page_count, split_subquestions, default_error_causes, default_error_note)
     VALUES (?, ?, 'uploaded', ?, ?, ?, ?)`,
  )
    .bind(user.id, title, files.length, splitSubquestions, JSON.stringify(defaultCauses), defaultNote)
    .run();
  const paperId = Number(inserted.meta.last_row_id);

  // P1-4: 若页面上传或创建任务中途失败，清理已上传的 R2 对象与半成品批次记录
  const uploadedKeys: string[] = [];
  try {
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const pageNo = i + 1;
      const key = `u${user.id}/papers/${paperId}/p${pageNo}_${crypto.randomUUID()}`;
      await env.FILES.put(key, await f.arrayBuffer(), { httpMetadata: { contentType: f.type } });
      uploadedKeys.push(key);
      await env.DB.prepare(
        'INSERT INTO paper_pages (paper_id, user_id, page_no, r2_key, content_type) VALUES (?, ?, ?, ?, ?)',
      )
        .bind(paperId, user.id, pageNo, key, f.type)
        .run();
    }

    const created = await createSegmentJob(env, user.id, paperId);
    if (!created) throw new Error('创建切题任务失败');

    const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
      .bind(paperId, user.id)
      .first<PaperImportRow>();
    if (!paper) throw new Error('读取新建批次失败');

    return json({ paper: paperView(paper), job: jobView(created.job) }, 201);
  } catch (err) {
    if (uploadedKeys.length > 0) {
      await env.FILES.delete(uploadedKeys).catch((e) => console.error('R2 paper rollback failed:', e));
    }
    await env.DB.prepare('DELETE FROM paper_imports WHERE id = ? AND user_id = ?')
      .bind(paperId, user.id)
      .run()
      .catch(() => undefined);
    return error(err instanceof Error ? err.message : '上传创建切题任务失败', 500);
  }
};
