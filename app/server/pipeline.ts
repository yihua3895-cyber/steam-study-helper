import { str, type Env } from './lib';
import type { AiJob } from './jobs';
import { setKnowledgePoints } from './mistakes';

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

    const mergedMeta = {
      ...existingMeta,
      solve: solveMeta,
      last_failed_kind: null,
    };

    await env.DB.prepare(
      `UPDATE mistakes
       SET correct_answer = ?, correction = ?, pipeline_state = 'ready', ai_meta = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    )
      .bind(finalAnswer, correction, JSON.stringify(mergedMeta), job.mistake_id, job.user_id)
      .run();
  }
}
