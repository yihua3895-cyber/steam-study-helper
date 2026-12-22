import { error, json, readJson, requireUser, type Handler } from '../../../../server/lib';
import { parseErrorCausesJson, type PaperCandidateRow, type PaperImportRow } from '../../../../server/papers';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

interface CandidateImportResult {
  candidate_id: number;
  label: string;
  status: 'imported' | 'reused' | 'failed';
  mistake_id: number | null;
  error?: string;
}

async function deleteUnusedR2Key(env: Parameters<Handler>[0]['env'], key: string) {
  const referenced = await env.DB.prepare('SELECT 1 AS ok FROM mistake_images WHERE r2_key = ? LIMIT 1')
    .bind(key)
    .first<{ ok: number }>();
  if (referenced) return;
  await env.FILES.delete(key).catch(() => undefined);
}

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const paperId = idOf(params.id);
  const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, user.id)
    .first<PaperImportRow>();
  if (!paper) return error('没有找到这份录题导入记录', 404);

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

  if (candidates.length === 0) return error('没有找到对应的候选题', 404);

  const defaultCauses = JSON.stringify(parseErrorCausesJson(paper.default_error_causes));
  const defaultNote = (paper.default_error_note ?? '').trim().slice(0, 1000);

  const foundIdSet = new Set(candidates.map((c) => c.id));
  const mistakeIds: number[] = [];
  const results: CandidateImportResult[] = [];

  // P1-8: 对请求中包含但不存在/已失效的候选 ID 明确记录为失败，不静默忽略
  for (const requestedId of candidateIds) {
    if (!foundIdSet.has(requestedId)) {
      results.push({
        candidate_id: requestedId,
        label: '',
        status: 'failed',
        mistake_id: null,
        error: '候选题不存在或已失效，请刷新后重试',
      });
    }
  }

  for (const c of candidates) {
    if (c.mistake_id) {
      mistakeIds.push(c.mistake_id);
      results.push({ candidate_id: c.id, label: c.label, status: 'reused', mistake_id: c.mistake_id });
      continue;
    }

    // P1-7: 大题拆出的小问必须存在大题完整图（key 与 R2 对象均不可缺失），绝不静默回退局部图
    const isSubQuestion = Boolean(c.sub_label);
    let imgObj = null;
    if (isSubQuestion) {
      if (!c.parent_crop_r2_key) {
        results.push({
          candidate_id: c.id,
          label: c.label,
          status: 'failed',
          mistake_id: null,
          error: '大题完整图片缺失，无法补全公共题干，请重新切题',
        });
        continue;
      }
      imgObj = await env.FILES.get(c.parent_crop_r2_key);
      if (!imgObj) {
        results.push({
          candidate_id: c.id,
          label: c.label,
          status: 'failed',
          mistake_id: null,
          error: '大题完整图片缺失，无法补全公共题干，请重新切题',
        });
        continue;
      }
    } else {
      imgObj = await env.FILES.get(c.crop_r2_key);
      if (!imgObj) {
        results.push({
          candidate_id: c.id,
          label: c.label,
          status: 'failed',
          mistake_id: null,
          error: '候选题裁切图片缺失，无法导入',
        });
        continue;
      }
    }

    const cropBytes = await imgObj.arrayBuffer();
    const newKey = `u${user.id}/${crypto.randomUUID()}`;
    await env.FILES.put(newKey, cropBytes, {
      httpMetadata: { contentType: 'image/jpeg' },
    });

    const source = [paper.title, c.label].filter(Boolean).join(' · ').slice(0, 120);
    const aiMeta: Record<string, unknown> = {};
    if (isSubQuestion) {
      aiMeta.transcribe_target = {
        is_subquestion: true,
        parent_label: c.parent_label ?? '',
        sub_label: c.sub_label,
        preview_stem: c.preview_stem ?? '',
        image_scope: c.parent_crop_r2_key ? 'full_parent' : 'sub_crop',
      };
    }

    try {
      // P0-1 & P1-2: 将校验候选题存在、插入错题、写入图片、绑定候选题与创建转写任务放入同一原子事务
      const [insRes, , updRes] = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO mistakes (user_id, source, error_causes, error_note, pipeline_state, ai_meta, paper_candidate_id)
           SELECT ?, ?, ?, ?, 'transcribing', ?, ?
           WHERE EXISTS (
             SELECT 1 FROM paper_candidates
             WHERE id = ? AND paper_id = ? AND user_id = ? AND mistake_id IS NULL
           )`,
        ).bind(user.id, source, defaultCauses, defaultNote, JSON.stringify(aiMeta), c.id, c.id, paperId, user.id),
        env.DB.prepare(
          `INSERT INTO mistake_images (mistake_id, user_id, r2_key, content_type)
           SELECT m.id, ?, ?, 'image/jpeg'
           FROM mistakes m
           WHERE m.paper_candidate_id = ? AND m.user_id = ?
             AND NOT EXISTS (SELECT 1 FROM mistake_images mi WHERE mi.mistake_id = m.id)`,
        ).bind(user.id, newKey, c.id, user.id),
        env.DB.prepare(
          `UPDATE paper_candidates
           SET mistake_id = (SELECT id FROM mistakes WHERE paper_candidate_id = ? AND user_id = ?)
           WHERE id = ? AND paper_id = ? AND user_id = ? AND mistake_id IS NULL
             AND EXISTS (SELECT 1 FROM mistakes WHERE paper_candidate_id = ? AND user_id = ?)`,
        ).bind(c.id, user.id, c.id, paperId, user.id, c.id, user.id),
        env.DB.prepare(
          `INSERT INTO ai_jobs (user_id, mistake_id, kind, status, stem_version)
           SELECT ?, m.id, 'transcribe', 'pending', NULL
           FROM mistakes m
           WHERE m.paper_candidate_id = ? AND m.user_id = ?
             AND NOT EXISTS (
               SELECT 1 FROM ai_jobs j
               WHERE j.user_id = ? AND j.mistake_id = m.id
                 AND j.kind IN ('transcribe', 'ocr')
                 AND j.status IN ('pending', 'processing')
             )`,
        ).bind(user.id, c.id, user.id, user.id),
      ]);

      const insertedCount = Number(insRes.meta.changes ?? 0);
      const updatedCount = Number(updRes.meta.changes ?? 0);

      if (insertedCount > 0 && updatedCount > 0) {
        const mistakeId = Number(insRes.meta.last_row_id);
        mistakeIds.push(mistakeId);
        results.push({ candidate_id: c.id, label: c.label, status: 'imported', mistake_id: mistakeId });
        continue;
      }

      // 未插入新错题（可能被并发 select 抢先导入，或被并发 retry 删除）：仅在未被任何 mistake_images 引用时删除 newKey
      await deleteUnusedR2Key(env, newKey);
      const existing = await env.DB.prepare(
        `SELECT COALESCE(
           (SELECT id FROM mistakes WHERE paper_candidate_id = ? AND user_id = ?),
           (SELECT mistake_id FROM paper_candidates WHERE id = ? AND paper_id = ? AND user_id = ?)
         ) AS id`,
      )
        .bind(c.id, user.id, c.id, paperId, user.id)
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
          error: '候选题已被重新切分或已失效，请刷新后重试',
        });
      }
    } catch (err) {
      // 事务已回滚：仅确认未被 mistake_images 引用后删除 newKey，绝不误删已提交错题的图片
      await deleteUnusedR2Key(env, newKey);
      const existing = await env.DB.prepare(
        `SELECT COALESCE(
           (SELECT id FROM mistakes WHERE paper_candidate_id = ? AND user_id = ?),
           (SELECT mistake_id FROM paper_candidates WHERE id = ? AND paper_id = ? AND user_id = ?)
         ) AS id`,
      )
        .bind(c.id, user.id, c.id, paperId, user.id)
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
        error: results[0]?.error || '所选候选题裁切图片缺失或导入失败，未能创建错题',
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
