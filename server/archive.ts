import type { Env } from './lib';
import {
  bumpPendingL1AndMaybeConsolidate,
  getProfileSynthesis,
  listMemoryFacts,
  type MemoryFactView,
  type ProfileSynthesisView,
} from './memory';
import { getTextbookForKps, type TextbookEntry } from './textbook';

export const MASTERY_STATES = ['unlearned', 'learning', 'consolidating', 'mastered'] as const;
export type MasteryState = (typeof MASTERY_STATES)[number];

export const EXPLAIN_STYLES = ['foundation', 'guided', 'concise'] as const;
export type ExplainStyle = (typeof EXPLAIN_STYLES)[number];

export interface LearningPreferences {
  explain_style: ExplainStyle;
  daily_goal: number;
}

export interface VariantStep {
  role: 'strategy' | 'key_step' | 'final_answer';
  label: string;
  prompt: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface VariantHint {
  level: number;
  title: string;
  content: string;
}

export interface VariantRubric {
  key_ideas: string[];
  boundary_checks: string[];
  quick_chips: string[];
  reference_solution: string;
}

export interface PracticeVariantRow {
  id: number;
  kp_id: number;
  user_id: number | null;
  source_mistake_id: number | null;
  variant_kind: 'immediate' | 'followup';
  tier: 'basic' | 'deep';
  title: string;
  stem: string;
  steps_json: string;
  hints_json: string;
  explain_json: string;
  rubric_json?: string;
  origin: 'preset' | 'ai';
  created_at: string;
}

export interface KpMasteryRow {
  user_id: number;
  kp_id: number;
  state: MasteryState;
  consecutive_independent: number;
  first_independent_variant_id: number | null;
  first_independent_at: string | null;
  last_attempt_at: string | null;
  next_review_at: string | null;
  updated_at: string;
}

export interface LearnerContext {
  preferences: LearningPreferences;
  top_error_causes: { cause: string; count: number }[];
  weak_kps: { id: number; chapter: string; name: string; state: MasteryState; mistake_count: number }[];
  recent_error_notes: string[];
  memory_synthesis: ProfileSynthesisView;
  memory_facts: MemoryFactView[];
  textbook_entries: TextbookEntry[];
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function parseSqliteTimeMs(ts: string | null | undefined): number | null {
  if (!ts) return null;
  const iso = ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function hoursBetween(earlierIso: string | null | undefined, laterMs = Date.now()): number | null {
  const earlierMs = parseSqliteTimeMs(earlierIso);
  if (earlierMs === null) return null;
  return (laterMs - earlierMs) / 3_600_000;
}

export async function getPreferences(env: Env, userId: number): Promise<LearningPreferences> {
  const row = await env.DB.prepare('SELECT explain_style, daily_goal FROM learning_preferences WHERE user_id = ?')
    .bind(userId)
    .first<{ explain_style: string; daily_goal: number }>();
  if (!row) return { explain_style: 'guided', daily_goal: 5 };
  const style = (EXPLAIN_STYLES as readonly string[]).includes(row.explain_style)
    ? (row.explain_style as ExplainStyle)
    : 'guided';
  const goal = Math.max(1, Math.min(30, Number(row.daily_goal) || 5));
  return { explain_style: style, daily_goal: goal };
}

export async function savePreferences(
  env: Env,
  userId: number,
  input: { explain_style?: unknown; daily_goal?: unknown },
): Promise<LearningPreferences> {
  const current = await getPreferences(env, userId);
  const style = (EXPLAIN_STYLES as readonly string[]).includes(input.explain_style as string)
    ? (input.explain_style as ExplainStyle)
    : current.explain_style;
  const rawGoal = Number(input.daily_goal);
  const goal = Number.isInteger(rawGoal) && rawGoal >= 1 && rawGoal <= 30 ? rawGoal : current.daily_goal;

  await env.DB.prepare(
    `INSERT INTO learning_preferences (user_id, explain_style, daily_goal, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       explain_style = excluded.explain_style,
       daily_goal = excluded.daily_goal,
       updated_at = datetime('now')`,
  )
    .bind(userId, style, goal)
    .run();

  return { explain_style: style, daily_goal: goal };
}

/** 录入或更新错题知识点时，将尚未学习的知识点自动置为「学习中」并留存证据。 */
export async function ensureLearningOnMistake(
  env: Env,
  userId: number,
  mistakeId: number,
  kpIds: number[],
  sourceLabel = '',
): Promise<void> {
  const uniqueIds = [...new Set(kpIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (uniqueIds.length === 0) return;

  for (const kpId of uniqueIds) {
    const existing = await env.DB.prepare('SELECT state FROM kp_mastery WHERE user_id = ? AND kp_id = ?')
      .bind(userId, kpId)
      .first<{ state: MasteryState }>();

    if (!existing || existing.state === 'unlearned') {
      const fromState = existing?.state ?? 'unlearned';
      const label = sourceLabel.trim() ? `「${sourceLabel.trim()}」` : `#${mistakeId}`;
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO kp_mastery (user_id, kp_id, state, next_review_at, updated_at)
           VALUES (?, ?, 'learning', datetime('now'), datetime('now'))
           ON CONFLICT(user_id, kp_id) DO UPDATE SET
             state = 'learning',
             next_review_at = datetime('now'),
             updated_at = datetime('now')`,
        ).bind(userId, kpId),
        env.DB.prepare(
          `INSERT INTO kp_mastery_events (user_id, kp_id, from_state, to_state, reason, evidence_type, mistake_id, meta)
           VALUES (?, ?, ?, 'learning', ?, 'mistake', ?, '{}')`,
        ).bind(userId, kpId, fromState, `录入关联错题${label}`, mistakeId),
      ]);
    }
  }
}

export function parseVariantSteps(raw: string): VariantStep[] {
  const list = parseJson<unknown[]>(raw, []);
  return list
    .filter((item): item is VariantStep => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      role: item.role === 'strategy' || item.role === 'key_step' || item.role === 'final_answer' ? item.role : 'key_step',
      label: String(item.label || ''),
      prompt: String(item.prompt || ''),
      options: Array.isArray(item.options) ? item.options.map(String) : [],
      correct_index: Number.isInteger(item.correct_index) ? item.correct_index : 0,
      explanation: String(item.explanation || ''),
    }));
}

export function parseVariantHints(raw: string): VariantHint[] {
  const list = parseJson<unknown[]>(raw, []);
  return list
    .filter((item): item is VariantHint => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      level: Number(item.level) || idx + 1,
      title: String(item.title || `第 ${idx + 1} 级提示`),
      content: String(item.content || ''),
    }));
}

export function parseVariantRubric(raw: string | null | undefined, fallbackStepsRaw?: string): VariantRubric {
  const parsed = parseJson<Record<string, unknown>>(raw, {});
  const keyIdeas = Array.isArray(parsed.key_ideas) ? parsed.key_ideas.map(String).filter(Boolean) : [];
  const boundaryChecks = Array.isArray(parsed.boundary_checks)
    ? parsed.boundary_checks.map(String).filter(Boolean)
    : [];
  const quickChips = Array.isArray(parsed.quick_chips) ? parsed.quick_chips.map(String).filter(Boolean) : [];
  const refSol = typeof parsed.reference_solution === 'string' ? parsed.reference_solution.trim() : '';

  if (keyIdeas.length > 0 || refSol) {
    return {
      key_ideas: keyIdeas,
      boundary_checks: boundaryChecks,
      quick_chips: quickChips,
      reference_solution: refSol,
    };
  }

  // 兜底兼容早期仅含 steps_json 的变式
  const steps = fallbackStepsRaw ? parseVariantSteps(fallbackStepsRaw) : [];
  return {
    key_ideas: steps.slice(0, -1).map((s) => `${s.label}：${s.options[s.correct_index] || s.explanation}`),
    boundary_checks: steps.map((s) => s.explanation).filter(Boolean).slice(0, 2),
    quick_chips: ['先看定义域与限制条件', '写出核心等价转化', '检查边界与等号'],
    reference_solution: steps
      .map((s) => `${s.label}：${s.options[s.correct_index] || ''}（${s.explanation}）`)
      .join('；'),
  };
}

export interface PracticeVariantStateRow {
  user_id: number;
  variant_id: number;
  session_status: 'active' | 'passed' | 'gave_up';
  active_round_start_turn_id: number;
  has_seen_solution: number;
  has_received_guide: number;
  has_completed_attempt: number;
  last_attempt_id: number | null;
  last_outcome_json: string;
  updated_at: string;
}

export async function getVariantState(
  env: Env,
  userId: number,
  variantId: number,
): Promise<PracticeVariantStateRow | null> {
  return (
    (await env.DB.prepare('SELECT * FROM practice_variant_states WHERE user_id = ? AND variant_id = ?')
      .bind(userId, variantId)
      .first<PracticeVariantStateRow>()) ?? null
  );
}

/** 对话式「讲思路」变式检验：AI 认可思路到位即过关，无需算完整道题。 */
export async function recordIdeaCheckAttemptAndUpdateMastery(
  env: Env,
  userId: number,
  variant: PracticeVariantRow,
  input: { passed: boolean; usedGuide: boolean; userSummary?: string; isMock?: boolean; alreadyExposed?: boolean },
) {
  const passed = Boolean(input.passed);
  const isMock = Boolean(input.isMock);

  // B16: 离线模拟判定不写入正式掌握度与学习画像，仅记录隔离后的 is_mock = 1 尝试
  if (isMock) {
    const insertMock = await env.DB.prepare(
      `INSERT INTO practice_attempts
        (user_id, variant_id, kp_id, selected_indices_json, step_results_json,
         key_steps_correct, final_correct, used_hints, is_independent_success, is_mock)
       VALUES (?, ?, ?, '[]', ?, ?, ?, ?, 0, 1)`,
    )
      .bind(
        userId,
        variant.id,
        variant.kp_id,
        JSON.stringify([passed]),
        passed ? 1 : 0,
        passed ? 1 : 0,
        input.usedGuide ? 1 : 0,
      )
      .run();
    const attemptId = Number(insertMock.meta.last_row_id);
    const effectiveExplainJson = await resolveVariantExplainJson(env, userId, variant.id, variant.explain_json);
    return {
      attempt_id: attemptId,
      passed,
      used_guide: Boolean(input.usedGuide),
      is_independent_success: false,
      is_mock: true,
      mastery: null,
      explain_page: effectiveExplainJson ? parseJson<Record<string, unknown> | null>(effectiveExplainJson, null) : null,
    };
  }

  // B08: 检查该用户历史上是否已在该题看过解析、受过引导或已有作答记录，防止清空对话刷独立掌握
  const [stateRow, priorAttempt] = await Promise.all([
    getVariantState(env, userId, variant.id),
    env.DB.prepare('SELECT id FROM practice_attempts WHERE user_id = ? AND variant_id = ? AND is_mock = 0 LIMIT 1')
      .bind(userId, variant.id)
      .first<{ id: number }>(),
  ]);
  const previouslyExposed =
    Boolean(input.alreadyExposed) ||
    Boolean(priorAttempt) ||
    Boolean(stateRow && (stateRow.has_seen_solution || stateRow.has_received_guide || stateRow.has_completed_attempt));

  const usedGuide = Boolean(input.usedGuide) || previouslyExposed;
  const isIndependentSuccess = passed && !usedGuide;

  const insertAttempt = await env.DB.prepare(
    `INSERT INTO practice_attempts
      (user_id, variant_id, kp_id, selected_indices_json, step_results_json,
       key_steps_correct, final_correct, used_hints, is_independent_success, is_mock)
     VALUES (?, ?, ?, '[]', ?, ?, ?, ?, ?, 0)`,
  )
    .bind(
      userId,
      variant.id,
      variant.kp_id,
      JSON.stringify([passed]),
      passed ? 1 : 0,
      passed ? 1 : 0,
      usedGuide ? 1 : 0,
      isIndependentSuccess ? 1 : 0,
    )
    .run();
  const attemptId = Number(insertAttempt.meta.last_row_id);

  const current = await env.DB.prepare('SELECT * FROM kp_mastery WHERE user_id = ? AND kp_id = ?')
    .bind(userId, variant.kp_id)
    .first<KpMasteryRow>();

  const fromState: MasteryState = current?.state ?? 'unlearned';
  let toState: MasteryState = fromState;
  let consecutive = current?.consecutive_independent ?? 0;
  let firstVariantId = current?.first_independent_variant_id ?? null;
  let firstAt = current?.first_independent_at ?? null;
  let nextReviewSql: string | null = current?.next_review_at ?? null;
  let reason = '';
  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const plus24hIso = new Date(Date.now() + 24 * 3_600_000).toISOString().replace('T', ' ').slice(0, 19);
  const meta: Record<string, unknown> = {
    mode: 'idea_dialog',
    used_guide: usedGuide,
    passed,
    tier: variant.tier,
    ...(input.userSummary ? { user_summary: input.userSummary.slice(0, 180) } : {}),
  };

  if (isIndependentSuccess) {
    if (fromState === 'unlearned' || fromState === 'learning') {
      toState = 'consolidating';
      consecutive = 1;
      firstVariantId = variant.id;
      firstAt = nowIso;
      nextReviewSql = plus24hIso;
      reason = '首轮无引导准确讲清核心思路与易错边界，进入「待巩固」，24 小时后隔日复测新变式即可升级已掌握';
    } else if (fromState === 'consolidating') {
      const elapsed = hoursBetween(firstAt);
      if (firstVariantId !== null && firstVariantId !== variant.id && elapsed !== null && elapsed >= 24) {
        toState = 'mastered';
        consecutive = Math.max(2, consecutive + 1);
        nextReviewSql = null;
        meta.hours_since_first = Math.floor(elapsed);
        reason = `间隔 ${Math.floor(elapsed)} 小时，在新变式上再次无引导讲清思路，达到「已掌握」`;
      } else if (firstVariantId === null || firstAt === null) {
        toState = 'consolidating';
        consecutive = 1;
        firstVariantId = variant.id;
        firstAt = nowIso;
        nextReviewSql = plus24hIso;
        reason = '首次无引导独立讲清思路，已开启 24 小时隔日复测计时';
      } else if (firstVariantId === variant.id) {
        toState = 'consolidating';
        reason = '同一变式再次讲通思路，升级「已掌握」需在另一道新变式上隔日无引导通过';
      } else {
        toState = 'consolidating';
        const remainHours = Math.max(1, Math.ceil(24 - (elapsed ?? 0)));
        meta.hours_since_first = elapsed !== null ? Math.floor(elapsed) : 0;
        reason = `无引导讲清新变式思路，距首次独立通过还差约 ${remainHours} 小时（满 24 小时隔日复测即可升级已掌握）`;
      }
    } else {
      toState = 'mastered';
      consecutive += 1;
      reason = '「已掌握」状态下再次无引导准确讲清思路，巩固成功';
    }
  } else if (passed && usedGuide) {
    if (previouslyExposed) {
      toState = fromState === 'unlearned' ? 'learning' : fromState;
      reason = '本题此前已看过解析或作答过，重练通过已记录；升级「已掌握」需在未做过的新变式上无引导独立通过';
    } else if (fromState === 'unlearned' || fromState === 'learning') {
      toState = 'consolidating';
      consecutive = 0;
      nextReviewSql = nowIso;
      reason = '经 AI 追问引导后讲通核心思路，进入「待巩固」，下次可尝试首轮独立讲清';
    } else {
      toState = fromState;
      reason = `经 AI 引导后讲通本题思路，状态保持「${stateLabel(fromState)}」`;
    }
  } else {
    consecutive = 0;
    if (fromState === 'mastered') {
      toState = 'consolidating';
      firstVariantId = null;
      firstAt = null;
      nextReviewSql = nowIso;
      reason = '新变式思路卡壳，从「已掌握」回落至「待巩固」';
    } else if (fromState === 'unlearned') {
      toState = 'learning';
      nextReviewSql = nowIso;
      reason = '首次变式思路未通，进入「学习中」，建议结合解析与沪教版教材复习';
    } else {
      toState = fromState;
      nextReviewSql = nowIso;
      reason = '本题核心思路尚有缺口，建议复盘解析或收入错题本后再练';
    }
  }

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO kp_mastery
        (user_id, kp_id, state, consecutive_independent, first_independent_variant_id,
         first_independent_at, last_attempt_at, next_review_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, datetime('now'))
       ON CONFLICT(user_id, kp_id) DO UPDATE SET
         state = excluded.state,
         consecutive_independent = excluded.consecutive_independent,
         first_independent_variant_id = excluded.first_independent_variant_id,
         first_independent_at = excluded.first_independent_at,
         last_attempt_at = datetime('now'),
         next_review_at = excluded.next_review_at,
         updated_at = datetime('now')`,
    ).bind(userId, variant.kp_id, toState, consecutive, firstVariantId, firstAt, nextReviewSql),
    env.DB.prepare(
      `INSERT INTO kp_mastery_events
        (user_id, kp_id, from_state, to_state, reason, evidence_type, variant_id, attempt_id, meta)
       VALUES (?, ?, ?, ?, ?, 'practice', ?, ?, ?)`,
    ).bind(userId, variant.kp_id, fromState, toState, reason, variant.id, attemptId, JSON.stringify(meta)),
  ]);

  await bumpPendingL1AndMaybeConsolidate(env, userId);

  const effectiveExplainJson = await resolveVariantExplainJson(env, userId, variant.id, variant.explain_json);
  return {
    attempt_id: attemptId,
    passed,
    used_guide: usedGuide,
    is_independent_success: isIndependentSuccess,
    mastery: {
      from_state: fromState,
      to_state: toState,
      changed: fromState !== toState,
      reason,
      next_review_at: nextReviewSql,
    },
    explain_page: effectiveExplainJson ? parseJson<Record<string, unknown> | null>(effectiveExplainJson, null) : null,
  };
}

export async function resolveVariantExplainJson(
  env: Env,
  userId: number,
  variantId: number,
  fallbackExplainJson: string,
): Promise<string> {
  const userRow = await env.DB.prepare(
    'SELECT explain_json FROM variant_user_explains WHERE user_id = ? AND variant_id = ?',
  )
    .bind(userId, variantId)
    .first<{ explain_json: string }>();
  if (userRow?.explain_json && userRow.explain_json.trim()) {
    return userRow.explain_json;
  }
  return fallbackExplainJson || '';
}

export async function evaluateAttemptAndUpdateMastery(
  env: Env,
  userId: number,
  variant: PracticeVariantRow,
  selectedIndices: number[],
  usedHints: number,
) {
  const steps = parseVariantSteps(variant.steps_json);
  if (steps.length < 2) {
    throw new Error('变式题步骤数据不完整');
  }
  const normalizedSelected = steps.map((_, idx) => {
    const val = Number(selectedIndices[idx]);
    return Number.isInteger(val) ? val : -1;
  });
  const stepResults = steps.map((s, idx) => normalizedSelected[idx] === s.correct_index);
  const keyStepsCorrect = stepResults.slice(0, -1).every(Boolean);
  const finalCorrect = stepResults[stepResults.length - 1] === true;
  const hintsLevel = Math.max(0, Math.min(3, Math.floor(Number(usedHints) || 0)));
  const isIndependentSuccess = keyStepsCorrect && finalCorrect && hintsLevel === 0;

  const insertAttempt = await env.DB.prepare(
    `INSERT INTO practice_attempts
      (user_id, variant_id, kp_id, selected_indices_json, step_results_json,
       key_steps_correct, final_correct, used_hints, is_independent_success)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      userId,
      variant.id,
      variant.kp_id,
      JSON.stringify(normalizedSelected),
      JSON.stringify(stepResults),
      keyStepsCorrect ? 1 : 0,
      finalCorrect ? 1 : 0,
      hintsLevel,
      isIndependentSuccess ? 1 : 0,
    )
    .run();
  const attemptId = Number(insertAttempt.meta.last_row_id);

  const current = await env.DB.prepare('SELECT * FROM kp_mastery WHERE user_id = ? AND kp_id = ?')
    .bind(userId, variant.kp_id)
    .first<KpMasteryRow>();

  const fromState: MasteryState = current?.state ?? 'unlearned';
  let toState: MasteryState = fromState;
  let consecutive = current?.consecutive_independent ?? 0;
  let firstVariantId = current?.first_independent_variant_id ?? null;
  let firstAt = current?.first_independent_at ?? null;
  let nextReviewSql: string | null = current?.next_review_at ?? null;
  let reason = '';
  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const plus24hIso = new Date(Date.now() + 24 * 3_600_000).toISOString().replace('T', ' ').slice(0, 19);
  const meta: Record<string, unknown> = {
    used_hints: hintsLevel,
    key_steps_ok: keyStepsCorrect,
    final_ok: finalCorrect,
    tier: variant.tier,
  };

  if (isIndependentSuccess) {
    if (fromState === 'unlearned' || fromState === 'learning') {
      toState = 'consolidating';
      consecutive = 1;
      firstVariantId = variant.id;
      firstAt = nowIso;
      nextReviewSql = plus24hIso;
      reason = '无提示独立完成变式题（关键步与终答全对），24 小时后复测新变式即可升级「已掌握」';
    } else if (fromState === 'consolidating') {
      const elapsed = hoursBetween(firstAt);
      if (firstVariantId !== null && firstVariantId !== variant.id && elapsed !== null && elapsed >= 24) {
        toState = 'mastered';
        consecutive = Math.max(2, consecutive + 1);
        nextReviewSql = null;
        meta.hours_since_first = Math.floor(elapsed);
        reason = `间隔 ${Math.floor(elapsed)} 小时，在新变式上再次无提示独立成功，达到「已掌握」`;
      } else if (firstVariantId === null || firstAt === null) {
        toState = 'consolidating';
        consecutive = 1;
        firstVariantId = variant.id;
        firstAt = nowIso;
        nextReviewSql = plus24hIso;
        reason = '首次无提示独立完成新变式，已开启 24 小时隔日复测计时';
      } else if (firstVariantId === variant.id) {
        toState = 'consolidating';
        reason = '同一变式重做全对，但升级「已掌握」需在不同新变式上隔日独立完成';
      } else {
        toState = 'consolidating';
        const remainHours = Math.max(1, Math.ceil(24 - (elapsed ?? 0)));
        meta.hours_since_first = elapsed !== null ? Math.floor(elapsed) : 0;
        reason = `独立完成新变式，距首次独立成功还差约 ${remainHours} 小时（满 24 小时隔日复测即可升级已掌握）`;
      }
    } else {
      toState = 'mastered';
      consecutive += 1;
      reason = '「已掌握」状态下再次无提示独立巩固成功';
    }
  } else if (keyStepsCorrect && finalCorrect && hintsLevel > 0) {
    if (fromState === 'unlearned' || fromState === 'learning') {
      toState = 'consolidating';
      consecutive = 0;
      nextReviewSql = nowIso;
      reason = `借助第 ${hintsLevel} 级提示完成关键步与终答，进入「待巩固」，下次请尝试无提示独立完成`;
    } else {
      toState = fromState;
      reason = `借助第 ${hintsLevel} 级提示完成本题，状态保持「${stateLabel(fromState)}」`;
    }
  } else if (keyStepsCorrect && !finalCorrect) {
    if (fromState === 'unlearned') {
      toState = 'learning';
      nextReviewSql = nowIso;
      reason = '首次作答关键推理步正确，仅最终计算失误，进入「学习中」';
    } else if (fromState === 'mastered') {
      toState = 'mastered';
      reason = '关键推理步正确，仅最终计算失误，按规则保持「已掌握」不降级';
    } else {
      toState = fromState;
      reason = '关键推理步正确，仅最终计算失误，注意最后一步运算核验';
    }
  } else {
    // 关键推理步出错
    consecutive = 0;
    if (fromState === 'mastered') {
      toState = 'consolidating';
      firstVariantId = null;
      firstAt = null;
      nextReviewSql = nowIso;
      reason = '新题暴露关键推理步错误，从「已掌握」回落至「待巩固」';
    } else if (fromState === 'unlearned') {
      toState = 'learning';
      nextReviewSql = nowIso;
      reason = '首次作答关键推理步有误，进入「学习中」';
    } else {
      toState = fromState;
      nextReviewSql = nowIso;
      reason = '关键推理步有误，建议结合解析巩固后再练同类变式';
    }
  }

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO kp_mastery
        (user_id, kp_id, state, consecutive_independent, first_independent_variant_id,
         first_independent_at, last_attempt_at, next_review_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, datetime('now'))
       ON CONFLICT(user_id, kp_id) DO UPDATE SET
         state = excluded.state,
         consecutive_independent = excluded.consecutive_independent,
         first_independent_variant_id = excluded.first_independent_variant_id,
         first_independent_at = excluded.first_independent_at,
         last_attempt_at = datetime('now'),
         next_review_at = excluded.next_review_at,
         updated_at = datetime('now')`,
    ).bind(userId, variant.kp_id, toState, consecutive, firstVariantId, firstAt, nextReviewSql),
    env.DB.prepare(
      `INSERT INTO kp_mastery_events
        (user_id, kp_id, from_state, to_state, reason, evidence_type, variant_id, attempt_id, meta)
       VALUES (?, ?, ?, ?, ?, 'practice', ?, ?, ?)`,
    ).bind(userId, variant.kp_id, fromState, toState, reason, variant.id, attemptId, JSON.stringify(meta)),
  ]);

  const effectiveExplainJson = await resolveVariantExplainJson(env, userId, variant.id, variant.explain_json);
  return {
    attempt_id: attemptId,
    step_results: stepResults,
    key_steps_correct: keyStepsCorrect,
    final_correct: finalCorrect,
    used_hints: hintsLevel,
    is_independent_success: isIndependentSuccess,
    mastery: {
      from_state: fromState,
      to_state: toState,
      changed: fromState !== toState,
      reason,
      next_review_at: nextReviewSql,
    },
    steps_review: steps.map((s, idx) => ({
      role: s.role,
      label: s.label,
      correct_index: s.correct_index,
      selected_index: normalizedSelected[idx],
      correct: stepResults[idx],
      explanation: s.explanation,
    })),
    explain_page: effectiveExplainJson ? parseJson<Record<string, unknown> | null>(effectiveExplainJson, null) : null,
  };
}

function stateLabel(s: MasteryState): string {
  switch (s) {
    case 'unlearned':
      return '尚未学习';
    case 'learning':
      return '学习中';
    case 'consolidating':
      return '待巩固';
    case 'mastered':
      return '已掌握';
  }
}

export async function buildLearnerContext(env: Env, userId: number, focusKpIds: number[] = []): Promise<LearnerContext> {
  const [preferences, mistakesRes, masteryRes, memorySynthesis, memoryFacts, textbookEntries] = await Promise.all([
    getPreferences(env, userId),
    env.DB.prepare(
      `SELECT m.id, m.error_causes, m.error_note, m.created_at
       FROM mistakes m WHERE m.user_id = ? ORDER BY m.created_at DESC LIMIT 60`,
    )
      .bind(userId)
      .all<{ id: number; error_causes: string; error_note: string; created_at: string }>(),
    env.DB.prepare(
      `SELECT k.id, k.chapter, k.name, COALESCE(km.state, 'unlearned') AS state,
              (SELECT COUNT(*) FROM mistake_kps mk JOIN mistakes m ON m.id = mk.mistake_id
               WHERE mk.kp_id = k.id AND m.user_id = ?) AS mistake_count
       FROM knowledge_points k
       LEFT JOIN kp_mastery km ON km.kp_id = k.id AND km.user_id = ?
       WHERE km.state IN ('learning', 'consolidating') OR mistake_count > 0
       ORDER BY CASE km.state WHEN 'learning' THEN 0 WHEN 'consolidating' THEN 1 ELSE 2 END, mistake_count DESC, k.sort_order, k.id
       LIMIT 8`,
    )
      .bind(userId, userId)
      .all<{ id: number; chapter: string; name: string; state: MasteryState; mistake_count: number }>(),
    getProfileSynthesis(env, userId),
    listMemoryFacts(env, userId, { includeAll: false, kpIds: focusKpIds }),
    getTextbookForKps(env, focusKpIds),
  ]);

  const causeCounts = new Map<string, number>();
  const recentNotes: string[] = [];
  for (const m of mistakesRes.results) {
    const causes = parseJson<string[]>(m.error_causes, []);
    for (const c of causes) {
      causeCounts.set(c, (causeCounts.get(c) ?? 0) + 1);
    }
    if (m.error_note && m.error_note.trim() && recentNotes.length < 5) {
      recentNotes.push(m.error_note.trim().slice(0, 140));
    }
  }

  // 如果指定了当前题目知识点，优先把该知识点下的错题卡点说明排在前面
  if (focusKpIds.length > 0) {
    const marks = focusKpIds.map(() => '?').join(',');
    const focusNotes = await env.DB.prepare(
      `SELECT DISTINCT m.error_note FROM mistakes m
       JOIN mistake_kps mk ON mk.mistake_id = m.id
       WHERE m.user_id = ? AND mk.kp_id IN (${marks}) AND trim(m.error_note) != ''
       ORDER BY m.created_at DESC LIMIT 3`,
    )
      .bind(userId, ...focusKpIds)
      .all<{ error_note: string }>();
    const prioritized = focusNotes.results.map((r) => r.error_note.trim().slice(0, 140));
    for (const n of recentNotes) {
      if (!prioritized.includes(n) && prioritized.length < 5) prioritized.push(n);
    }
    recentNotes.length = 0;
    recentNotes.push(...prioritized);
  }

  const topErrorCauses = [...causeCounts.entries()]
    .map(([cause, count]) => ({ cause, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    preferences,
    top_error_causes: topErrorCauses,
    weak_kps: masteryRes.results,
    recent_error_notes: recentNotes,
    memory_synthesis: memorySynthesis,
    memory_facts: memoryFacts.slice(0, 8),
    textbook_entries: textbookEntries,
  };
}

export async function buildArchiveSummary(env: Env, userId: number) {
  const [
    preferences,
    kpsRes,
    masteryRes,
    mistakeKpRes,
    mistakesRes,
    variantsRes,
    attemptsRes,
    exposedStatesRes,
    eventsRes,
    prereqRes,
    memoryFacts,
    memorySynthesis,
  ] = await Promise.all([
      getPreferences(env, userId),
      env.DB.prepare(
        `SELECT id, book, chapter, chapter_code, section_code, section_name, name, sort_order
         FROM knowledge_points ORDER BY sort_order, id`,
      ).all<{
        id: number;
        book: string;
        chapter: string;
        chapter_code: string;
        section_code: string;
        section_name: string;
        name: string;
        sort_order: number;
      }>(),
      env.DB.prepare('SELECT * FROM kp_mastery WHERE user_id = ?').bind(userId).all<KpMasteryRow>(),
      env.DB.prepare(
        `SELECT mk.kp_id, m.error_causes, m.status
         FROM mistake_kps mk JOIN mistakes m ON m.id = mk.mistake_id
         WHERE m.user_id = ?`,
      )
        .bind(userId)
        .all<{ kp_id: number; error_causes: string; status: string }>(),
      env.DB.prepare('SELECT id, error_causes, status FROM mistakes WHERE user_id = ?')
        .bind(userId)
        .all<{ id: number; error_causes: string; status: string }>(),
      env.DB.prepare(
        `SELECT v.id, v.kp_id, v.variant_kind, v.tier, v.title, v.origin,
                CASE WHEN trim(COALESCE(NULLIF(vue.explain_json, ''), v.explain_json)) != '' THEN 1 ELSE 0 END AS has_video
         FROM practice_variants v
         LEFT JOIN variant_user_explains vue ON vue.variant_id = v.id AND vue.user_id = ?
         WHERE v.user_id IS NULL OR v.user_id = ?
         ORDER BY CASE v.origin WHEN 'ai' THEN 0 ELSE 1 END, v.id`,
      )
        .bind(userId, userId)
        .all<{
          id: number;
          kp_id: number;
          variant_kind: 'immediate' | 'followup';
          tier: 'basic' | 'deep';
          title: string;
          origin: 'preset' | 'ai';
          has_video: number;
        }>(),
      env.DB.prepare(
        `SELECT id, variant_id, kp_id, is_independent_success, key_steps_correct, final_correct, used_hints, created_at
         FROM practice_attempts WHERE user_id = ? AND is_mock = 0 ORDER BY created_at DESC, id DESC`,
      )
        .bind(userId)
        .all<{
          id: number;
          variant_id: number;
          kp_id: number;
          is_independent_success: number;
          key_steps_correct: number;
          final_correct: number;
          used_hints: number;
          created_at: string;
        }>(),
      env.DB.prepare(
        `SELECT variant_id FROM practice_variant_states
         WHERE user_id = ? AND (has_seen_solution = 1 OR has_completed_attempt = 1)`,
      )
        .bind(userId)
        .all<{ variant_id: number }>(),
      env.DB.prepare(
        `SELECT e.id, e.kp_id, k.chapter, k.section_code, k.name AS kp_name, e.from_state, e.to_state,
                e.reason, e.evidence_type, e.mistake_id, e.variant_id, e.attempt_id, e.created_at,
                m.source AS mistake_source, v.title AS variant_title
         FROM kp_mastery_events e
         JOIN knowledge_points k ON k.id = e.kp_id
         LEFT JOIN mistakes m ON m.id = e.mistake_id
         LEFT JOIN practice_variants v ON v.id = e.variant_id
         WHERE e.user_id = ?
         ORDER BY e.created_at DESC, e.id DESC LIMIT 20`,
      )
        .bind(userId)
        .all<{
          id: number;
          kp_id: number;
          chapter: string;
          section_code: string;
          kp_name: string;
          from_state: MasteryState;
          to_state: MasteryState;
          reason: string;
          evidence_type: string;
          mistake_id: number | null;
          variant_id: number | null;
          attempt_id: number | null;
          created_at: string;
          mistake_source: string | null;
          variant_title: string | null;
        }>(),
      env.DB.prepare(
        `SELECT p.kp_id, p.prereq_kp_id, p.note, k.section_code, k.name AS prereq_name
         FROM kp_prerequisites p
         JOIN knowledge_points k ON k.id = p.prereq_kp_id`,
      ).all<{ kp_id: number; prereq_kp_id: number; note: string; section_code: string; prereq_name: string }>(),
      listMemoryFacts(env, userId, { includeAll: true }),
      getProfileSynthesis(env, userId),
    ]);

  const masteryByKp = new Map<number, KpMasteryRow>();
  for (const r of masteryRes.results) masteryByKp.set(r.kp_id, r);

  const mistakeCountByKp = new Map<number, number>();
  const kpCauseMap = new Map<number, Map<string, number>>();
  for (const mk of mistakeKpRes.results) {
    mistakeCountByKp.set(mk.kp_id, (mistakeCountByKp.get(mk.kp_id) ?? 0) + 1);
    const causes = parseJson<string[]>(mk.error_causes, []);
    if (!kpCauseMap.has(mk.kp_id)) kpCauseMap.set(mk.kp_id, new Map());
    const cm = kpCauseMap.get(mk.kp_id)!;
    for (const c of causes) cm.set(c, (cm.get(c) ?? 0) + 1);
  }

  const globalCauseCounts = new Map<string, number>();
  for (const m of mistakesRes.results) {
    for (const c of parseJson<string[]>(m.error_causes, [])) {
      globalCauseCounts.set(c, (globalCauseCounts.get(c) ?? 0) + 1);
    }
  }

  const variantsByKp = new Map<number, typeof variantsRes.results>();
  for (const v of variantsRes.results) {
    if (!variantsByKp.has(v.kp_id)) variantsByKp.set(v.kp_id, []);
    variantsByKp.get(v.kp_id)!.push(v);
  }

  const attemptCountByKp = new Map<number, number>();
  const attemptedVariantIds = new Set<number>();
  for (const s of exposedStatesRes.results) attemptedVariantIds.add(s.variant_id);
  const todayStartMs = Date.now() - 24 * 3_600_000;
  let todayAttempts = 0;
  // B22: 首轮独立通过率严格按每道变式题的第一次有效结算（最小 id）统计，不把重做混入首轮
  const firstAttemptByVariant = new Map<number, { id: number; is_independent_success: number }>();
  for (const a of attemptsRes.results) {
    attemptCountByKp.set(a.kp_id, (attemptCountByKp.get(a.kp_id) ?? 0) + 1);
    attemptedVariantIds.add(a.variant_id);
    const prevFirst = firstAttemptByVariant.get(a.variant_id);
    if (!prevFirst || a.id < prevFirst.id) {
      firstAttemptByVariant.set(a.variant_id, { id: a.id, is_independent_success: a.is_independent_success });
    }
    const ms = parseSqliteTimeMs(a.created_at);
    if (ms !== null && ms >= todayStartMs) todayAttempts++;
  }
  const firstRoundTotal = firstAttemptByVariant.size;
  let firstRoundIndependent = 0;
  for (const entry of firstAttemptByVariant.values()) {
    if (entry.is_independent_success) firstRoundIndependent++;
  }

  const counts: Record<MasteryState, number> = {
    unlearned: 0,
    learning: 0,
    consolidating: 0,
    mastered: 0,
  };

  interface RecItem {
    kp_id: number;
    chapter: string;
    section_code: string;
    section_name: string;
    name: string;
    state: MasteryState;
    priority_rank: number;
    priority_kind: 'due_retest' | 'weak_learning' | 'consolidating_next';
    badge: string;
    reason: string;
    mistake_count: number;
    top_cause: string | null;
    recommended_variant_id: number | null;
    recommended_variant_title: string | null;
    recommended_variant_tier: 'basic' | 'deep' | null;
    has_video: boolean;
    prereq_tip: { kp_id: number; section_code: string; name: string; note: string } | null;
  }

  const prereqByKp = new Map<number, typeof prereqRes.results>();
  for (const p of prereqRes.results) {
    if (!prereqByKp.has(p.kp_id)) prereqByKp.set(p.kp_id, []);
    prereqByKp.get(p.kp_id)!.push(p);
  }

  const recommendations: RecItem[] = [];
  const chaptersMap = new Map<
    string,
    {
      chapter: string;
      book: string;
      items: {
        id: number;
        book: string;
        chapter: string;
        section_code: string;
        section_name: string;
        name: string;
        state: MasteryState;
        mistake_count: number;
        attempt_count: number;
        next_review_at: string | null;
        due_retest: boolean;
        variant_count: number;
        deep_variant_count: number;
      }[];
    }
  >();

  for (const kp of kpsRes.results) {
    const mRow = masteryByKp.get(kp.id);
    const mistakeCount = mistakeCountByKp.get(kp.id) ?? 0;
    const state: MasteryState = mRow ? mRow.state : mistakeCount > 0 ? 'learning' : 'unlearned';
    counts[state]++;

    const kpVariants = variantsByKp.get(kp.id) ?? [];
    const elapsedSinceFirst = hoursBetween(mRow?.first_independent_at);
    const isDueRetest =
      state === 'consolidating' &&
      mRow?.first_independent_variant_id !== null &&
      mRow?.first_independent_variant_id !== undefined &&
      elapsedSinceFirst !== null &&
      elapsedSinceFirst >= 24;

    if (!chaptersMap.has(kp.chapter)) {
      chaptersMap.set(kp.chapter, { chapter: kp.chapter, book: kp.book || '沪教版·必修第一册', items: [] });
    }
    chaptersMap.get(kp.chapter)!.items.push({
      id: kp.id,
      book: kp.book || '沪教版·必修第一册',
      chapter: kp.chapter,
      section_code: kp.section_code || '',
      section_name: kp.section_name || '',
      name: kp.name,
      state,
      mistake_count: mistakeCount,
      attempt_count: attemptCountByKp.get(kp.id) ?? 0,
      next_review_at: mRow?.next_review_at ?? null,
      due_retest: isDueRetest,
      variant_count: kpVariants.length,
      deep_variant_count: kpVariants.filter((v) => v.tier === 'deep').length,
    });

    if (state === 'learning' || state === 'consolidating') {
      const causeEntries = [...(kpCauseMap.get(kp.id)?.entries() ?? [])].sort((a, b) => b[1] - a[1]);
      const topCause = causeEntries[0]?.[0] ?? null;

      let picked = null as (typeof kpVariants)[number] | null;
      if (isDueRetest) {
        // B09: 隔日复测只能推荐未完成、未曝光答案且不同于首次独立题的新变式；无合适题时返回 null 以展示「AI 生成专属思路变式」
        const eligibleRetest = kpVariants.filter(
          (v) => v.id !== mRow?.first_independent_variant_id && !attemptedVariantIds.has(v.id),
        );
        picked =
          eligibleRetest.find((v) => v.variant_kind === 'followup') ??
          eligibleRetest[0] ??
          null;
      } else {
        picked = kpVariants.find((v) => !attemptedVariantIds.has(v.id)) ?? kpVariants[0] ?? null;
      }

      // 检查是否有尚未掌握的前置基础知识点
      const weakPrereq = (prereqByKp.get(kp.id) ?? []).find((p) => {
        const ps = masteryByKp.get(p.prereq_kp_id)?.state ?? 'unlearned';
        return ps === 'unlearned' || ps === 'learning';
      });
      const prereqTip = weakPrereq
        ? {
            kp_id: weakPrereq.prereq_kp_id,
            section_code: weakPrereq.section_code,
            name: weakPrereq.prereq_name,
            note: weakPrereq.note,
          }
        : null;

      if (isDueRetest) {
        recommendations.push({
          kp_id: kp.id,
          chapter: kp.chapter,
          section_code: kp.section_code || '',
          section_name: kp.section_name || '',
          name: kp.name,
          state,
          priority_rank: 1000 + Math.min(200, Math.floor(elapsedSinceFirst ?? 24)),
          priority_kind: 'due_retest',
          badge: '到期隔日复测',
          reason: `已间隔 ${Math.floor(elapsedSinceFirst ?? 24)} 小时，用自己的话讲清新变式思路即可升级「已掌握」`,
          mistake_count: mistakeCount,
          top_cause: topCause,
          recommended_variant_id: picked?.id ?? null,
          recommended_variant_title: picked?.title ?? null,
          recommended_variant_tier: picked?.tier ?? null,
          has_video: Boolean(picked?.has_video),
          prereq_tip: null,
        });
      } else if (state === 'learning') {
        recommendations.push({
          kp_id: kp.id,
          chapter: kp.chapter,
          section_code: kp.section_code || '',
          section_name: kp.section_name || '',
          name: kp.name,
          state,
          priority_rank: 500 + mistakeCount * 40 + (picked ? 20 : 0),
          priority_kind: 'weak_learning',
          badge: mistakeCount > 0 ? '薄弱点讲思路' : '学习中首测',
          reason:
            mistakeCount > 0
              ? `关联 ${mistakeCount} 道错题${topCause ? `，高频错因「${topCause}」` : ''}，口述核心思路过关即可减轻负担`
              : '尚未完成首次讲思路检验，向 AI 讲清方法即可进入「待巩固」',
          mistake_count: mistakeCount,
          top_cause: topCause,
          recommended_variant_id: picked?.id ?? null,
          recommended_variant_title: picked?.title ?? null,
          recommended_variant_tier: picked?.tier ?? null,
          has_video: Boolean(picked?.has_video),
          prereq_tip: prereqTip,
        });
      } else {
        const remainH = elapsedSinceFirst !== null ? Math.max(1, Math.ceil(24 - elapsedSinceFirst)) : null;
        recommendations.push({
          kp_id: kp.id,
          chapter: kp.chapter,
          section_code: kp.section_code || '',
          section_name: kp.section_name || '',
          name: kp.name,
          state,
          priority_rank: 200 + mistakeCount * 20,
          priority_kind: 'consolidating_next',
          badge: remainH ? `约 ${remainH}h 后复测` : '待巩固强化',
          reason: remainH
            ? `已完成首次独立通过，约 ${remainH} 小时后可隔日讲思路冲击「已掌握」`
            : '上次经 AI 引导通过，建议尝试首轮独立讲清一道新变式',
          mistake_count: mistakeCount,
          top_cause: topCause,
          recommended_variant_id: picked?.id ?? null,
          recommended_variant_title: picked?.title ?? null,
          recommended_variant_tier: picked?.tier ?? null,
          has_video: Boolean(picked?.has_video),
          prereq_tip: null,
        });
      }
    }
  }

  recommendations.sort((a, b) => b.priority_rank - a.priority_rank || a.kp_id - b.kp_id);

  const errorCauses = [...globalCauseCounts.entries()]
    .map(([cause, count]) => ({ cause, count }))
    .sort((a, b) => b.count - a.count);

  return {
    preferences,
    overview: {
      total_kps: kpsRes.results.length,
      counts,
      today_attempts: todayAttempts,
      daily_goal: preferences.daily_goal,
      total_attempts: attemptsRes.results.length,
      independent_rate:
        firstRoundTotal > 0 ? Math.round((firstRoundIndependent / firstRoundTotal) * 100) : null,
      total_mistakes: mistakesRes.results.length,
    },
    recommendations,
    chapters: [...chaptersMap.values()],
    error_causes: errorCauses,
    recent_events: eventsRes.results,
    memory_facts: memoryFacts,
    memory_synthesis: memorySynthesis,
  };
}
