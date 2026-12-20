import { ERROR_CAUSES, str, type Env } from './lib';
import {
  findJobById,
  findProcessingJob,
  isJobStaleForMistake,
  MAX_JOB_RESULT_CHARS,
  type AiJob,
} from './jobs';
import { setKnowledgePoints } from './mistakes';
import { ensureLearningOnMistake } from './archive';
import { applyConsolidationOutputs, bumpPendingL1AndMaybeConsolidate } from './memory';

function parseObjectStrict(raw: string): Record<string, unknown> | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function parseObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  return parseObjectStrict(raw) ?? {};
}

export type CompleteJobResult =
  | { ok: true; job: AiJob }
  | { ok: false; status: number; error: string };

/**
 * 校验任务回传负载、原子提交业务写入与任务终态。
 * 任何字段校验失败或数据库异常均不会提前把任务置为 done，便于重试且不产生重复产物。
 */
export async function completeJobWithOutputs(
  env: Env,
  jobId: number,
  body: { status: 'done' | 'failed'; result: string; error: string; outputs?: unknown },
  claimToken: string,
): Promise<CompleteJobResult> {
  const job = await findProcessingJob(env, jobId, claimToken);
  if (!job) {
    return { ok: false, status: 409, error: '任务不存在、已结束或领取凭据已失效' };
  }

  const token = job.claim_token;
  const trimmedError = body.error.slice(0, 2_000);

  if (body.status === 'done') {
    if (!body.result.trim()) {
      return { ok: false, status: 400, error: '完成任务时必须返回 result' };
    }
    if (body.result.length > MAX_JOB_RESULT_CHARS) {
      return {
        ok: false,
        status: 400,
        error: `任务结果超过 ${MAX_JOB_RESULT_CHARS} 字符上限，拒绝截断保存`,
      };
    }
  }

  const finishStmt = (variantIdExpr?: 'last_insert_rowid') =>
    variantIdExpr === 'last_insert_rowid'
      ? env.DB.prepare(
          `UPDATE ai_jobs
           SET status = 'done',
               variant_id = last_insert_rowid(),
               result = ?,
               error = '',
               progress = 100,
               finished_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?)`,
        ).bind(body.result, job.id, token)
      : env.DB.prepare(
          `UPDATE ai_jobs
           SET status = ?,
               result = ?,
               error = ?,
               progress = CASE WHEN ? = 'done' THEN 100 ELSE progress END,
               finished_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?)`,
        ).bind(body.status, body.status === 'done' ? body.result : '', trimmedError, body.status, job.id, token);

  const finalizeAndReload = async (jobUpdateChanges: number): Promise<CompleteJobResult> => {
    if (jobUpdateChanges === 0) {
      return { ok: false, status: 409, error: '任务不存在、已结束或领取凭据已失效' };
    }
    const fresh = await findJobById(env, job.id);
    if (!fresh) return { ok: false, status: 409, error: '任务不存在' };
    return { ok: true, job: fresh };
  };

  // 1. segment
  if (job.kind === 'segment' && job.paper_id) {
    if (body.status === 'failed') {
      const [, jobRes] = await env.DB.batch([
        env.DB.prepare(
          `UPDATE paper_imports SET status = 'failed', updated_at = datetime('now')
           WHERE id = ? AND user_id = ?
             AND EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))`,
        ).bind(job.paper_id, job.user_id, job.id, token),
        finishStmt(),
      ]);
      return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
    }
    const outputs =
      body.outputs && typeof body.outputs === 'object' && !Array.isArray(body.outputs)
        ? (body.outputs as Record<string, unknown>)
        : {};
    const inferredTitle = str(outputs.title, 120).trim();
    const paperStmt = inferredTitle
      ? env.DB.prepare(
          `UPDATE paper_imports
           SET status = 'awaiting_selection',
               title = CASE WHEN trim(title) = '' THEN ? ELSE title END,
               updated_at = datetime('now')
           WHERE id = ? AND user_id = ?
             AND EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))`,
        ).bind(inferredTitle, job.paper_id, job.user_id, job.id, token)
      : env.DB.prepare(
          `UPDATE paper_imports SET status = 'awaiting_selection', updated_at = datetime('now')
           WHERE id = ? AND user_id = ?
             AND EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))`,
        ).bind(job.paper_id, job.user_id, job.id, token);
    const [, jobRes] = await env.DB.batch([paperStmt, finishStmt()]);
    return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  }

  // 2. consolidate_memory
  if (job.kind === 'consolidate_memory') {
    if (body.status === 'done') {
      const parsed = parseObjectStrict(body.result);
      if (!parsed) {
        return { ok: false, status: 400, error: '记忆整理结果不是合法 JSON 对象' };
      }
      // 先验证仍持有任务，再写入记忆并原子收尾；若 applyConsolidationOutputs 失败任务仍可重试
      await applyConsolidationOutputs(env, job.user_id, body.result, job.request_meta);
    }
    const [jobRes] = await env.DB.batch([finishStmt()]);
    return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  }

  // 3. generate_variant
  if (job.kind === 'generate_variant') {
    if (body.status === 'failed') {
      const [jobRes] = await env.DB.batch([finishStmt()]);
      return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
    }

    const parsed = parseObjectStrict(body.result);
    if (!parsed) {
      return { ok: false, status: 400, error: '变式结果必须是合法 JSON 对象' };
    }
    const kpId = Number(parsed.kp_id) || job.kp_id || 0;
    if (!Number.isInteger(kpId) || kpId <= 0) {
      return { ok: false, status: 400, error: '变式结果缺少有效的知识点 kp_id' };
    }
    const stem = str(parsed.stem, 4000).trim();
    if (!stem) {
      return { ok: false, status: 400, error: '变式结果缺少题干 stem' };
    }
    const kpRow = await env.DB.prepare('SELECT id FROM knowledge_points WHERE id = ?')
      .bind(kpId)
      .first<{ id: number }>();
    if (!kpRow) {
      return { ok: false, status: 400, error: `知识点 #${kpId} 不存在` };
    }

    // 若已关联过变式（例如重放），避免重复建题
    if (job.variant_id) {
      const [jobRes] = await env.DB.batch([finishStmt()]);
      return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
    }

    const tier = parsed.tier === 'deep' ? 'deep' : 'basic';
    const variantKind = parsed.variant_kind === 'followup' ? 'followup' : 'immediate';
    const title = str(parsed.title, 120).trim() || 'AI 个性化变式题';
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

    const [, jobRes] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO practice_variants
          (kp_id, user_id, source_mistake_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, rubric_json, origin)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ai'
         WHERE EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))`,
      ).bind(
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
        job.id,
        token,
      ),
      finishStmt('last_insert_rowid'),
    ]);
    return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  }

  // 4. explain_variant — 始终写入按用户隔离的 variant_user_explains，公共预置行只读（B01）
  if (job.kind === 'explain_variant') {
    if (body.status === 'failed') {
      const [jobRes] = await env.DB.batch([finishStmt()]);
      return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
    }
    if (!job.variant_id) {
      return { ok: false, status: 400, error: '变式讲解任务缺少关联 variant_id' };
    }
    const parsed = parseObjectStrict(body.result);
    if (!parsed) {
      return { ok: false, status: 400, error: '变式讲解结果必须是合法 JSON 对象' };
    }
    const variantExists = await env.DB.prepare(
      'SELECT id FROM practice_variants WHERE id = ? AND (user_id IS NULL OR user_id = ?)',
    )
      .bind(job.variant_id, job.user_id)
      .first<{ id: number }>();
    if (!variantExists) {
      return { ok: false, status: 404, error: '关联变式题不存在或无权访问' };
    }

    const [, jobRes] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO variant_user_explains (user_id, variant_id, explain_json, updated_at)
         SELECT ?, ?, ?, datetime('now')
         WHERE EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))
         ON CONFLICT(user_id, variant_id) DO UPDATE SET
           explain_json = excluded.explain_json,
           updated_at = datetime('now')`,
      ).bind(job.user_id, job.variant_id, body.result, job.id, token),
      finishStmt(),
    ]);
    return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  }

  // 5. mistake jobs: transcribe / solve
  const isTranscribe = job.kind === 'transcribe' || job.kind === 'ocr';
  const isSolve = job.kind === 'solve' || job.kind === 'explain';
  if (!job.mistake_id || (!isTranscribe && !isSolve)) {
    const [jobRes] = await env.DB.batch([finishStmt()]);
    return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  }

  const row = await env.DB.prepare(
    'SELECT ai_meta, source, error_causes, stem_version FROM mistakes WHERE id = ? AND user_id = ?',
  )
    .bind(job.mistake_id, job.user_id)
    .first<{ ai_meta: string; source: string; error_causes: string; stem_version: number }>();
  if (!row) {
    const [jobRes] = await env.DB.batch([finishStmt()]);
    return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  }
  const existingMeta = parseObject(row.ai_meta);

  // B05: 若 solve 任务绑定的题干版本已落后于当前错题题干版本，禁止覆写错题当前答案或状态
  if (isSolve && isJobStaleForMistake(job, row.stem_version)) {
    const [jobRes] = await env.DB.batch([finishStmt()]);
    return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  }

  if (body.status === 'failed') {
    const mergedMeta = {
      ...existingMeta,
      last_failed_kind: isTranscribe ? 'transcribe' : 'solve',
    };
    const [, jobRes] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE mistakes SET pipeline_state = 'failed', ai_meta = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ? AND stem_version = ?
           AND EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))`,
      ).bind(JSON.stringify(mergedMeta), job.mistake_id, job.user_id, row.stem_version, job.id, token),
      finishStmt(),
    ]);
    return finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  }

  if (isTranscribe) {
    const parsed = parseObjectStrict(body.result);
    if (!parsed) {
      return { ok: false, status: 400, error: '识别结果必须是合法 JSON 对象' };
    }
    const parsedSource = str(parsed.source, 120).trim();
    // B19: 已有来源（整卷导入的试卷名+题号，或用户手动维护来源）不被覆盖，仅在当前为空时采用识图来源
    const nextSource = row.source.trim() || parsedSource;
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
        detected_source: parsedSource,
        uncertain,
        is_multi_question: isMultiQuestion,
      },
      last_failed_kind: null,
    };

    const [, jobRes] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE mistakes
         SET source = ?, stem = ?, my_answer = ?, pipeline_state = 'needs_review', ai_meta = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?
           AND EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))`,
      ).bind(nextSource, stem, myAnswer, JSON.stringify(mergedMeta), job.mistake_id, job.user_id, job.id, token),
      finishStmt(),
    ]);
    const done = await finalizeAndReload(Number(jobRes.meta.changes ?? 0));
    if (!done.ok) return done;
    await setKnowledgePoints(env, job.mistake_id, kpIds);
    await ensureLearningOnMistake(env, job.user_id, job.mistake_id, kpIds, nextSource);
    return done;
  }

  // isSolve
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

  const existingCauses = (() => {
    try {
      const arr = JSON.parse(row.error_causes || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  })();

  const { stale: _clearedStale, ...restMeta } = existingMeta;
  const mergedMeta = {
    ...restMeta,
    solve: {
      ...solveMeta,
      stem_version: row.stem_version,
      ...(suggestedKpIds.length > 0 ? { auto_kp_ids: suggestedKpIds } : {}),
      ...(suggestedCauses.length > 0 ? { suggested_error_causes: suggestedCauses } : {}),
    },
    last_failed_kind: null,
  };

  const nextErrorCauses =
    existingCauses.length === 0 && suggestedCauses.length > 0 ? JSON.stringify(suggestedCauses) : null;

  const mistakeStmt = nextErrorCauses
    ? env.DB.prepare(
        `UPDATE mistakes
         SET correct_answer = ?, correction = ?, error_causes = ?, pipeline_state = 'ready', ai_meta = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ? AND stem_version = ?
           AND EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))`,
      ).bind(finalAnswer, correction, nextErrorCauses, JSON.stringify(mergedMeta), job.mistake_id, job.user_id, row.stem_version, job.id, token)
    : env.DB.prepare(
        `UPDATE mistakes
         SET correct_answer = ?, correction = ?, pipeline_state = 'ready', ai_meta = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ? AND stem_version = ?
           AND EXISTS (SELECT 1 FROM ai_jobs WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?))`,
      ).bind(finalAnswer, correction, JSON.stringify(mergedMeta), job.mistake_id, job.user_id, row.stem_version, job.id, token);

  const [mistakeRes, jobRes] = await env.DB.batch([mistakeStmt, finishStmt()]);
  const done = await finalizeAndReload(Number(jobRes.meta.changes ?? 0));
  if (!done.ok) return done;

  if (Number(mistakeRes.meta.changes ?? 0) > 0) {
    if (suggestedKpIds.length > 0) {
      const { results: currentKps } = await env.DB.prepare('SELECT kp_id FROM mistake_kps WHERE mistake_id = ?')
        .bind(job.mistake_id)
        .all<{ kp_id: number }>();
      if (currentKps.length === 0) {
        await setKnowledgePoints(env, job.mistake_id, suggestedKpIds);
        await ensureLearningOnMistake(env, job.user_id, job.mistake_id, suggestedKpIds, row.source);
      }
    }
    await bumpPendingL1AndMaybeConsolidate(env, job.user_id);
  }
  return done;
}
