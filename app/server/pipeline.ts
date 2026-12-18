import { ERROR_CAUSES, str, type Env } from './lib';
import type { AiJob } from './jobs';
import { setKnowledgePoints } from './mistakes';
import { ensureLearningOnMistake } from './archive';
import { applyConsolidationOutputs, bumpPendingL1AndMaybeConsolidate } from './memory';

function parseObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function applyJobOutputs(
  env: Env,
  job: AiJob,
  body: { status: 'done' | 'failed'; result: string; error: string; outputs?: unknown },
): Promise<void> {
  if (job.kind === 'segment' && job.paper_id) {
    if (body.status === 'failed') {
      await env.DB.prepare(
        `UPDATE paper_imports SET status = 'failed', updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
      )
        .bind(job.paper_id, job.user_id)
        .run();
      return;
    }
    const outputs =
      body.outputs && typeof body.outputs === 'object' && !Array.isArray(body.outputs)
        ? (body.outputs as Record<string, unknown>)
        : {};
    const inferredTitle = str(outputs.title, 120).trim();
    if (inferredTitle) {
      await env.DB.prepare(
        `UPDATE paper_imports
         SET status = 'awaiting_selection',
             title = CASE WHEN trim(title) = '' THEN ? ELSE title END,
             updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
      )
        .bind(inferredTitle, job.paper_id, job.user_id)
        .run();
    } else {
      await env.DB.prepare(
        `UPDATE paper_imports SET status = 'awaiting_selection', updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
      )
        .bind(job.paper_id, job.user_id)
        .run();
    }
    return;
  }

  if (job.kind === 'consolidate_memory') {
    if (body.status === 'done' && body.result.trim()) {
      await applyConsolidationOutputs(env, job.user_id, body.result);
    }
    return;
  }

  if (job.kind === 'generate_variant') {
    if (body.status !== 'done') return;
    const parsed = parseObject(body.result);
    const kpId = Number(parsed.kp_id) || job.kp_id;
    if (!kpId) return;
    const tier = parsed.tier === 'deep' ? 'deep' : 'basic';
    const variantKind = parsed.variant_kind === 'followup' ? 'followup' : 'immediate';
    const title = str(parsed.title, 120).trim() || 'AI 个性化变式题';
    const stem = str(parsed.stem, 4000).trim();
    const steps = Array.isArray(parsed.steps) ? parsed.steps : [];
    const hints = Array.isArray(parsed.hints) ? parsed.hints : [];
    const rubric =
      parsed.rubric && typeof parsed.rubric === 'object' && !Array.isArray(parsed.rubric)
        ? JSON.stringify(parsed.rubric)
        : '{}';
    const explainPage =
      parsed.explain_page && typeof parsed.explain_page === 'object' && !Array.isArray(parsed.explain_page)
        ? JSON.stringify(parsed.explain_page)
        : '';
    if (!stem) return;

    const inserted = await env.DB.prepare(
      `INSERT INTO practice_variants
        (kp_id, user_id, source_mistake_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, rubric_json, origin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ai')`,
    )
      .bind(
        kpId,
        job.user_id,
        job.mistake_id ?? null,
        variantKind,
        tier,
        title,
        stem,
        JSON.stringify(steps),
        JSON.stringify(hints),
        explainPage,
        rubric,
      )
      .run();
    const newVariantId = Number(inserted.meta.last_row_id);
    if (newVariantId > 0) {
      await env.DB.prepare('UPDATE ai_jobs SET variant_id = ? WHERE id = ?').bind(newVariantId, job.id).run();
    }
    return;
  }

  if (job.kind === 'explain_variant' && job.variant_id) {
    if (body.status !== 'done' || !body.result.trim()) return;
    await env.DB.prepare(
      `UPDATE practice_variants SET explain_json = ? WHERE id = ? AND (user_id IS NULL OR user_id = ?)`,
    )
      .bind(body.result.slice(0, 50_000), job.variant_id, job.user_id)
      .run();
    return;
  }

  if (!job.mistake_id) return;
  const isTranscribe = job.kind === 'transcribe' || job.kind === 'ocr';
  const isSolve = job.kind === 'solve' || job.kind === 'explain';
  if (!isTranscribe && !isSolve) return;

  const row = await env.DB.prepare('SELECT ai_meta FROM mistakes WHERE id = ? AND user_id = ?')
    .bind(job.mistake_id, job.user_id)
    .first<{ ai_meta: string }>();
  if (!row) return;
  const existingMeta = parseObject(row.ai_meta);

  if (body.status === 'failed') {
    const mergedMeta = {
      ...existingMeta,
      last_failed_kind: isTranscribe ? 'transcribe' : 'solve',
    };
    await env.DB.prepare(
      `UPDATE mistakes SET pipeline_state = 'failed', ai_meta = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    )
      .bind(JSON.stringify(mergedMeta), job.mistake_id, job.user_id)
      .run();
    return;
  }

  if (isTranscribe) {
    const parsed = parseObject(body.result);
    const source = str(parsed.source, 120).trim();
    const stem = str(parsed.stem, 5000).trim();
    const myAnswer = str(parsed.my_answer, 2000).trim();
    const printedAnswer = str(parsed.printed_answer, 2000).trim();
    const uncertain = Array.isArray(parsed.uncertain)
      ? parsed.uncertain
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 300))
          .slice(0, 20)
      : [];
    const isMultiQuestion = Boolean(parsed.is_multi_question);
    const kpIds = Array.isArray(parsed.kp_ids)
      ? [...new Set(parsed.kp_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 3)
      : [];

    const mergedMeta = {
      ...existingMeta,
      transcribe: {
        printed_answer: printedAnswer,
        uncertain,
        is_multi_question: isMultiQuestion,
      },
      last_failed_kind: null,
    };

    await env.DB.prepare(
      `UPDATE mistakes
       SET source = ?, stem = ?, my_answer = ?, pipeline_state = 'needs_review', ai_meta = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    )
      .bind(source, stem, myAnswer, JSON.stringify(mergedMeta), job.mistake_id, job.user_id)
      .run();
    await setKnowledgePoints(env, job.mistake_id, kpIds);
    await ensureLearningOnMistake(env, job.user_id, job.mistake_id, kpIds, source);
    return;
  }

  if (isSolve) {
    const outputs =
      body.outputs && typeof body.outputs === 'object' && !Array.isArray(body.outputs)
        ? (body.outputs as Record<string, unknown>)
        : {};
    const finalAnswer = str(outputs.final_answer, 2000).trim();
    const correction = str(outputs.correction, 10_000).trim();
    const solveMeta =
      outputs.meta && typeof outputs.meta === 'object' && !Array.isArray(outputs.meta)
        ? (outputs.meta as Record<string, unknown>)
        : {};

    const suggestedKpIds = Array.isArray(outputs.kp_ids)
      ? [...new Set(outputs.kp_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 3)
      : [];
    const suggestedCauses = Array.isArray(outputs.suggested_error_causes)
      ? [
          ...new Set(
            outputs.suggested_error_causes.filter((c): c is string =>
              (ERROR_CAUSES as readonly string[]).includes(c as string),
            ),
          ),
        ].slice(0, 3)
      : [];

    const existingMistake = await env.DB.prepare(
      'SELECT source, error_causes FROM mistakes WHERE id = ? AND user_id = ?',
    )
      .bind(job.mistake_id, job.user_id)
      .first<{ source: string; error_causes: string }>();

    const existingCauses = (() => {
      try {
        const arr = JSON.parse(existingMistake?.error_causes || '[]');
        return Array.isArray(arr) ? arr : [];
      } catch {
        return [];
      }
    })();

    const mergedMeta = {
      ...existingMeta,
      solve: {
        ...solveMeta,
        ...(suggestedKpIds.length > 0 ? { auto_kp_ids: suggestedKpIds } : {}),
        ...(suggestedCauses.length > 0 ? { suggested_error_causes: suggestedCauses } : {}),
      },
      last_failed_kind: null,
    };

    const nextErrorCauses =
      existingCauses.length === 0 && suggestedCauses.length > 0 ? JSON.stringify(suggestedCauses) : null;

    if (nextErrorCauses) {
      await env.DB.prepare(
        `UPDATE mistakes
         SET correct_answer = ?, correction = ?, error_causes = ?, pipeline_state = 'ready', ai_meta = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
      )
        .bind(finalAnswer, correction, nextErrorCauses, JSON.stringify(mergedMeta), job.mistake_id, job.user_id)
        .run();
    } else {
      await env.DB.prepare(
        `UPDATE mistakes
         SET correct_answer = ?, correction = ?, pipeline_state = 'ready', ai_meta = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
      )
        .bind(finalAnswer, correction, JSON.stringify(mergedMeta), job.mistake_id, job.user_id)
        .run();
    }

    if (suggestedKpIds.length > 0) {
      const { results: currentKps } = await env.DB.prepare('SELECT kp_id FROM mistake_kps WHERE mistake_id = ?')
        .bind(job.mistake_id)
        .all<{ kp_id: number }>();
      if (currentKps.length === 0) {
        await setKnowledgePoints(env, job.mistake_id, suggestedKpIds);
        await ensureLearningOnMistake(
          env,
          job.user_id,
          job.mistake_id,
          suggestedKpIds,
          existingMistake?.source ?? '',
        );
      }
    }
    await bumpPendingL1AndMaybeConsolidate(env, job.user_id);
  }
}
