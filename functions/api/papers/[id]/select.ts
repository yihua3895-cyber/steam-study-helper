import { error, json, readJson, requireUser, type Handler } from '../../../../server/lib';
import { createJob } from '../../../../server/jobs';
import type { PaperCandidateRow, PaperImportRow } from '../../../../server/papers';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

interface CandidateImportResult {
  candidate_id: number;
  label: string;
  status: 'imported' | 'reused' | 'failed';
  mistake_id: number | null;
  error?: string;
}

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
  const results: CandidateImportResult[] = [];

  for (const c of candidates) {
    if (c.mistake_id) {
      mistakeIds.push(c.mistake_id);
      results.push({ candidate_id: c.id, label: c.label, status: 'reused', mistake_id: c.mistake_id });
      continue;
    }

    const cropObj = await env.FILES.get(c.crop_r2_key);
    if (!cropObj) {
      results.push({
        candidate_id: c.id,
        label: c.label,
        status: 'failed',
        mistake_id: null,
        error: '候选题裁切图片缺失，无法导入',
      });
      continue;
    }

    const cropBytes = await cropObj.arrayBuffer();
    const newKey = `u${user.id}/${crypto.randomUUID()}`;
    await env.FILES.put(newKey, cropBytes, {
      httpMetadata: { contentType: 'image/jpeg' },
    });

    const source = [paper.title, c.label].filter(Boolean).join(' · ').slice(0, 120);

    try {
      const [insRes, , updRes] = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO mistakes (user_id, source, pipeline_state, paper_candidate_id)
           VALUES (?, ?, 'transcribing', ?)`,
        ).bind(user.id, source, c.id),
        env.DB.prepare(
          `INSERT INTO mistake_images (mistake_id, user_id, r2_key, content_type)
           VALUES (last_insert_rowid(), ?, ?, 'image/jpeg')`,
        ).bind(user.id, newKey),
        env.DB.prepare(
          `UPDATE paper_candidates SET mistake_id = (SELECT id FROM mistakes WHERE paper_candidate_id = ? AND user_id = ?)
           WHERE id = ? AND user_id = ? AND mistake_id IS NULL`,
        ).bind(c.id, user.id, c.id, user.id),
      ]);

      const mistakeId = Number(insRes.meta.last_row_id);
      if (mistakeId > 0 && Number(updRes.meta.changes ?? 0) > 0) {
        await createJob(env, user.id, mistakeId, 'transcribe');
        mistakeIds.push(mistakeId);
        results.push({ candidate_id: c.id, label: c.label, status: 'imported', mistake_id: mistakeId });
        continue;
      }

      // 罕见兜底：若更新候选题失败，清理本次上传文件并回查已有绑定
      await env.FILES.delete(newKey).catch(() => undefined);
      const existing = await env.DB.prepare('SELECT id FROM mistakes WHERE paper_candidate_id = ? AND user_id = ?')
        .bind(c.id, user.id)
        .first<{ id: number }>();
      if (existing) {
        mistakeIds.push(existing.id);
        results.push({ candidate_id: c.id, label: c.label, status: 'reused', mistake_id: existing.id });
      } else {
        results.push({
          candidate_id: c.id,
          label: c.label,
          status: 'failed',
          mistake_id: null,
          error: '导入错题时发生状态冲突，请重试',
        });
      }
    } catch (err) {
      // B10: 并发唯一约束冲突时清理多余 R2 副本并复用已创建的错题
      await env.FILES.delete(newKey).catch(() => undefined);
      const existing = await env.DB.prepare(
        `SELECT COALESCE(
           (SELECT id FROM mistakes WHERE paper_candidate_id = ? AND user_id = ?),
           (SELECT mistake_id FROM paper_candidates WHERE id = ? AND user_id = ?)
         ) AS id`,
      )
        .bind(c.id, user.id, c.id, user.id)
        .first<{ id: number | null }>();
      if (existing?.id) {
        mistakeIds.push(existing.id);
        results.push({ candidate_id: c.id, label: c.label, status: 'reused', mistake_id: existing.id });
      } else {
        results.push({
          candidate_id: c.id,
          label: c.label,
          status: 'failed',
          mistake_id: null,
          error: err instanceof Error ? err.message : '导入失败',
        });
      }
    }
  }

  const failedCount = results.filter((r) => r.status === 'failed').length;
  const importedCount = results.filter((r) => r.status === 'imported').length;
  const reusedCount = results.filter((r) => r.status === 'reused').length;

  // B11: 全部失败时严禁返回 201 或置为 done；部分失败保持 awaiting_selection 以便重试未完成项
  if (mistakeIds.length === 0 && failedCount > 0) {
    return json(
      {
        error: '所选候选题裁切图片缺失或导入失败，未能创建错题',
        mistake_ids: [],
        imported_count: 0,
        reused_count: 0,
        failed_count: failedCount,
        results,
      },
      422,
    );
  }

  if (failedCount === 0) {
    await env.DB.prepare(
      `UPDATE paper_imports SET status = 'done', updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
    )
      .bind(paperId, user.id)
      .run();
  }

  return json(
    {
      mistake_ids: mistakeIds,
      imported_count: importedCount,
      reused_count: reusedCount,
      failed_count: failedCount,
      partial: failedCount > 0,
      results,
    },
    failedCount > 0 ? 200 : 201,
  );
};
