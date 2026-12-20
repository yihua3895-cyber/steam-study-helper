import { error, json, requireUser, type Handler } from '../../../../server/lib';
import {
  getVariantState,
  parseVariantHints,
  parseVariantRubric,
  parseVariantSteps,
  resolveVariantExplainJson,
  type KpMasteryRow,
  type PracticeVariantRow,
} from '../../../../server/archive';
import { getTextbookForKps } from '../../../../server/textbook';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestGet: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!Number.isInteger(id) || id <= 0) return error('变式题 id 不正确');

  const row = await env.DB.prepare(
    'SELECT * FROM practice_variants WHERE id = ? AND (user_id IS NULL OR user_id = ?)',
  )
    .bind(id, user.id)
    .first<PracticeVariantRow>();
  if (!row) return error('没有找到这道变式题', 404);

  const url = new URL(request.url);
  const beforeIdRaw = Number(url.searchParams.get('before_id'));
  const beforeId = Number.isInteger(beforeIdRaw) && beforeIdRaw > 0 ? beforeIdRaw : null;
  const limitRaw = Number(url.searchParams.get('limit'));
  const turnLimit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(50, limitRaw) : 30;

  const variantState = await getVariantState(env, user.id, row.id);
  const roundStartId = variantState?.active_round_start_turn_id ?? 0;

  const dialogStmt = beforeId
    ? env.DB.prepare(
        `SELECT id, role, content, verdict, created_at FROM practice_dialog_turns
         WHERE user_id = ? AND variant_id = ? AND id > ? AND id < ?
         ORDER BY id DESC LIMIT ?`,
      ).bind(user.id, row.id, roundStartId, beforeId, turnLimit + 1)
    : env.DB.prepare(
        `SELECT id, role, content, verdict, created_at FROM practice_dialog_turns
         WHERE user_id = ? AND variant_id = ? AND id > ?
         ORDER BY id DESC LIMIT ?`,
      ).bind(user.id, row.id, roundStartId, turnLimit + 1);

  const [kp, mastery, lastAttempt, dialogRes, passTurnHit, textbookEntries, effectiveExplainJson] = await Promise.all([
    env.DB.prepare('SELECT id, book, chapter, section_code, section_name, name FROM knowledge_points WHERE id = ?')
      .bind(row.kp_id)
      .first<{ id: number; book: string; chapter: string; section_code: string; section_name: string; name: string }>(),
    env.DB.prepare('SELECT * FROM kp_mastery WHERE user_id = ? AND kp_id = ?')
      .bind(user.id, row.kp_id)
      .first<KpMasteryRow>(),
    env.DB.prepare(
      `SELECT id, selected_indices_json, step_results_json, key_steps_correct, final_correct, used_hints, is_independent_success, created_at
       FROM practice_attempts WHERE user_id = ? AND variant_id = ? AND is_mock = 0 ORDER BY id DESC LIMIT 1`,
    )
      .bind(user.id, row.id)
      .first<{
        id: number;
        selected_indices_json: string;
        step_results_json: string;
        key_steps_correct: number;
        final_correct: number;
        used_hints: number;
        is_independent_success: number;
        created_at: string;
      }>(),
    dialogStmt.all<{ id: number; role: 'user' | 'assistant'; content: string; verdict: string; created_at: string }>(),
    env.DB.prepare(
      `SELECT 1 AS hit FROM practice_dialog_turns
       WHERE user_id = ? AND variant_id = ? AND id > ? AND role = 'assistant' AND verdict = 'pass'
       LIMIT 1`,
    )
      .bind(user.id, row.id, roundStartId)
      .first<{ hit: number }>(),
    getTextbookForKps(env, [row.kp_id]),
    resolveVariantExplainJson(env, user.id, row.id, row.explain_json),
  ]);

  const hasMoreTurns = dialogRes.results.length > turnLimit;
  const dialogTurns = dialogRes.results.slice(0, turnLimit).reverse();

  const steps = parseVariantSteps(row.steps_json);
  const hints = parseVariantHints(row.hints_json);
  const rubric = parseVariantRubric(row.rubric_json, row.steps_json);

  // B13/B14: 显式区分追问中、已通过、已放弃（查看解析）与新一轮，不依赖被截断的聊天窗口推断
  const sessionStatus: 'active' | 'passed' | 'gave_up' = variantState
    ? variantState.session_status
    : passTurnHit?.hit
      ? 'passed'
      : 'active';
  const finished = sessionStatus === 'passed' || sessionStatus === 'gave_up';

  let lastOutcome: Record<string, unknown> | null = null;
  if (finished) {
    if (variantState?.last_outcome_json && variantState.last_outcome_json.trim() && variantState.last_outcome_json !== '{}') {
      try {
        const parsed = JSON.parse(variantState.last_outcome_json);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          lastOutcome = parsed as Record<string, unknown>;
        }
      } catch {
        lastOutcome = null;
      }
    }
    if (!lastOutcome) {
      lastOutcome = {
        verdict: sessionStatus === 'passed' ? 'pass' : 'gave_up',
        finished: true,
        reference_solution: rubric.reference_solution,
        mastery: null,
      };
    }
  }

  let explainPage: Record<string, unknown> | null = null;
  if (finished && effectiveExplainJson && effectiveExplainJson.trim()) {
    try {
      explainPage = JSON.parse(effectiveExplainJson) as Record<string, unknown>;
    } catch {
      explainPage = null;
    }
  }

  return json({
    variant: {
      id: row.id,
      kp_id: row.kp_id,
      source_mistake_id: row.source_mistake_id,
      variant_kind: row.variant_kind,
      tier: row.tier,
      title: row.title,
      stem: row.stem,
      origin: row.origin,
      has_video: Boolean(effectiveExplainJson && effectiveExplainJson.trim()),
      created_at: row.created_at,
      steps: steps.map(({ role, label, prompt, options }) => ({ role, label, prompt, options })),
      hints,
      quick_chips: rubric.quick_chips,
    },
    knowledge_point: kp,
    mastery_state: mastery?.state ?? 'unlearned',
    session_status: sessionStatus,
    finished,
    has_more_turns: hasMoreTurns,
    last_outcome: lastOutcome,
    last_attempt: lastAttempt
      ? {
          id: lastAttempt.id,
          key_steps_correct: Boolean(lastAttempt.key_steps_correct),
          final_correct: Boolean(lastAttempt.final_correct),
          used_hints: lastAttempt.used_hints,
          is_independent_success: Boolean(lastAttempt.is_independent_success),
          created_at: lastAttempt.created_at,
        }
      : null,
    dialog_turns: dialogTurns,
    explain_page: explainPage,
    textbook_entries: textbookEntries,
  });
};
