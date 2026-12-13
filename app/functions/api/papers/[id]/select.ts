import { error, json, readJson, requireUser, type Handler } from '../../../../server/lib';
import { createJob } from '../../../../server/jobs';
import type { PaperCandidateRow, PaperImportRow } from '../../../../server/papers';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const paperId = idOf(params.id);
  const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, user.id)
    .first<PaperImportRow>();
  if (!paper) return error('没有找到这份试卷导入记录', 404);

  const body = await readJson<{ candidate_ids?: unknown }>(request);
  const rawIds = Array.isArray(body?.candidate_ids) ? body.candidate_ids : [];
  const candidateIds = [...new Set(rawIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (candidateIds.length === 0) return error('请至少勾选 1 道题目');

  const candidates: PaperCandidateRow[] = [];
  const CHUNK_SIZE = 50;
  for (let i = 0; i < candidateIds.length; i += CHUNK_SIZE) {
    const chunk = candidateIds.slice(i, i + CHUNK_SIZE);
    const marks = chunk.map(() => '?').join(',');
    const { results } = await env.DB.prepare(
      `SELECT * FROM paper_candidates WHERE paper_id = ? AND user_id = ? AND id IN (${marks}) ORDER BY page_id, id`,
    )
      .bind(paperId, user.id, ...chunk)
      .all<PaperCandidateRow>();
    candidates.push(...results);
  }

  if (candidates.length === 0) return error('没有找到对应的候选题');

  const mistakeIds: number[] = [];
  for (const c of candidates) {
    if (c.mistake_id) {
      mistakeIds.push(c.mistake_id);
      continue;
    }

    const cropObj = await env.FILES.get(c.crop_r2_key);
    if (!cropObj) continue;

    const newKey = `u${user.id}/${crypto.randomUUID()}`;
    await env.FILES.put(newKey, await cropObj.arrayBuffer(), {
      httpMetadata: { contentType: 'image/jpeg' },
    });

    const source = [paper.title, c.label].filter(Boolean).join(' · ').slice(0, 120);
    const ins = await env.DB.prepare(
      `INSERT INTO mistakes (user_id, source, pipeline_state, paper_candidate_id)
       VALUES (?, ?, 'transcribing', ?)`,
    )
      .bind(user.id, source, c.id)
      .run();
    const mistakeId = Number(ins.meta.last_row_id);

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO mistake_images (mistake_id, user_id, r2_key, content_type) VALUES (?, ?, ?, 'image/jpeg')`,
      ).bind(mistakeId, user.id, newKey),
      env.DB.prepare('UPDATE paper_candidates SET mistake_id = ? WHERE id = ? AND user_id = ?').bind(
        mistakeId,
        c.id,
        user.id,
      ),
    ]);

    await createJob(env, user.id, mistakeId, 'transcribe');
    mistakeIds.push(mistakeId);
  }

  await env.DB.prepare(
    `UPDATE paper_imports SET status = 'done', updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
  )
    .bind(paperId, user.id)
    .run();

  return json({ mistake_ids: mistakeIds }, 201);
};
