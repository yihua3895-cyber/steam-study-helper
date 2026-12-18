import { error, json, requireUser, type Handler } from '../../../../server/lib';
import {
  parseVariantHints,
  parseVariantRubric,
  parseVariantSteps,
  type KpMasteryRow,
  type PracticeVariantRow,
} from '../../../../server/archive';
import { getTextbookForKps } from '../../../../server/textbook';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!Number.isInteger(id) || id <= 0) return error('变式题 id 不正确');

  const row = await env.DB.prepare(
    'SELECT * FROM practice_variants WHERE id = ? AND (user_id IS NULL OR user_id = ?)',
  )
    .bind(id, user.id)
    .first<PracticeVariantRow>();
  if (!row) return error('没有找到这道变式题', 404);

  const [kp, mastery, lastAttempt, dialogRes, textbookEntries] = await Promise.all([
    env.DB.prepare('SELECT id, book, chapter, section_code, section_name, name FROM knowledge_points WHERE id = ?')
      .bind(row.kp_id)
      .first<{ id: number; book: string; chapter: string; section_code: string; section_name: string; name: string }>(),
    env.DB.prepare('SELECT * FROM kp_mastery WHERE user_id = ? AND kp_id = ?')
      .bind(user.id, row.kp_id)
      .first<KpMasteryRow>(),
    env.DB.prepare(
      `SELECT id, selected_indices_json, step_results_json, key_steps_correct, final_correct, used_hints, is_independent_success, created_at
       FROM practice_attempts WHERE user_id = ? AND variant_id = ? ORDER BY id DESC LIMIT 1`,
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
    env.DB.prepare(
      `SELECT id, role, content, verdict, created_at FROM practice_dialog_turns
       WHERE user_id = ? AND variant_id = ? ORDER BY id ASC LIMIT 30`,
    )
      .bind(user.id, row.id)
      .all<{ id: number; role: 'user' | 'assistant'; content: string; verdict: string; created_at: string }>(),
    getTextbookForKps(env, [row.kp_id]),
  ]);

  const steps = parseVariantSteps(row.steps_json);
  const hints = parseVariantHints(row.hints_json);
  const rubric = parseVariantRubric(row.rubric_json, row.steps_json);
  const hasPassedOrFinished = dialogRes.results.some((t) => t.role === 'assistant' && t.verdict === 'pass');

  let explainPage: Record<string, unknown> | null = null;
  if (hasPassedOrFinished && row.explain_json && row.explain_json.trim()) {
    try {
      explainPage = JSON.parse(row.explain_json) as Record<string, unknown>;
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
      has_video: Boolean(row.explain_json && row.explain_json.trim()),
      created_at: row.created_at,
      steps: steps.map(({ role, label, prompt, options }) => ({ role, label, prompt, options })),
      hints,
      quick_chips: rubric.quick_chips,
    },
    knowledge_point: kp,
    mastery_state: mastery?.state ?? 'unlearned',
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
    dialog_turns: dialogRes.results,
    explain_page: explainPage,
    textbook_entries: textbookEntries,
  });
};
