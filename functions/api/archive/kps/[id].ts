import { error, json, requireUser, type Handler } from '../../../../server/lib';
import { hoursBetween, type KpMasteryRow, type MasteryState } from '../../../../server/archive';
import { listMemoryFacts } from '../../../../server/memory';
import { getTextbookForKps } from '../../../../server/textbook';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const kpId = idOf(params.id);
  if (!Number.isInteger(kpId) || kpId <= 0) return error('知识点 id 不正确');

  const kp = await env.DB.prepare(
    'SELECT id, book, chapter, chapter_code, section_code, section_name, name FROM knowledge_points WHERE id = ?',
  )
    .bind(kpId)
    .first<{
      id: number;
      book: string;
      chapter: string;
      chapter_code: string;
      section_code: string;
      section_name: string;
      name: string;
    }>();
  if (!kp) return error('没有找到这个知识点', 404);

  const [mastery, eventsRes, mistakesRes, variantsRes, attemptsRes, textbookEntries, prereqsRes, kpMemoryFacts] =
    await Promise.all([
    env.DB.prepare('SELECT * FROM kp_mastery WHERE user_id = ? AND kp_id = ?')
      .bind(user.id, kpId)
      .first<KpMasteryRow>(),
    env.DB.prepare(
      `SELECT e.id, e.from_state, e.to_state, e.reason, e.evidence_type,
              e.mistake_id, e.variant_id, e.attempt_id, e.meta, e.created_at,
              m.source AS mistake_source, v.title AS variant_title
       FROM kp_mastery_events e
       LEFT JOIN mistakes m ON m.id = e.mistake_id
       LEFT JOIN practice_variants v ON v.id = e.variant_id
       WHERE e.user_id = ? AND e.kp_id = ?
       ORDER BY e.created_at DESC, e.id DESC LIMIT 30`,
    )
      .bind(user.id, kpId)
      .all<{
        id: number;
        from_state: MasteryState;
        to_state: MasteryState;
        reason: string;
        evidence_type: string;
        mistake_id: number | null;
        variant_id: number | null;
        attempt_id: number | null;
        meta: string;
        created_at: string;
        mistake_source: string | null;
        variant_title: string | null;
      }>(),
    env.DB.prepare(
      `SELECT m.id, m.source, m.stem, m.status, m.error_causes, m.error_note, m.created_at
       FROM mistakes m
       JOIN mistake_kps mk ON mk.mistake_id = m.id
       WHERE m.user_id = ? AND mk.kp_id = ?
       ORDER BY m.created_at DESC, m.id DESC LIMIT 20`,
    )
      .bind(user.id, kpId)
      .all<{
        id: number;
        source: string;
        stem: string;
        status: string;
        error_causes: string;
        error_note: string;
        created_at: string;
      }>(),
    env.DB.prepare(
      `SELECT id, kp_id, source_mistake_id, variant_kind, tier, title, stem, origin,
              CASE WHEN trim(explain_json) != '' THEN 1 ELSE 0 END AS has_video, created_at
       FROM practice_variants
       WHERE kp_id = ? AND (user_id IS NULL OR user_id = ?)
       ORDER BY CASE origin WHEN 'ai' THEN 0 ELSE 1 END, id`,
    )
      .bind(kpId, user.id)
      .all<{
        id: number;
        kp_id: number;
        source_mistake_id: number | null;
        variant_kind: 'immediate' | 'followup';
        tier: 'basic' | 'deep';
        title: string;
        stem: string;
        origin: 'preset' | 'ai';
        has_video: number;
        created_at: string;
      }>(),
    env.DB.prepare(
      `SELECT variant_id, is_independent_success, key_steps_correct, final_correct, used_hints, created_at
       FROM practice_attempts WHERE user_id = ? AND kp_id = ? ORDER BY created_at DESC, id DESC LIMIT 30`,
    )
      .bind(user.id, kpId)
      .all<{
        variant_id: number;
        is_independent_success: number;
        key_steps_correct: number;
        final_correct: number;
        used_hints: number;
        created_at: string;
      }>(),
    getTextbookForKps(env, [kpId]),
    env.DB.prepare(
      `SELECT p.prereq_kp_id AS id, p.note, k.section_code, k.name, COALESCE(km.state, 'unlearned') AS state
       FROM kp_prerequisites p
       JOIN knowledge_points k ON k.id = p.prereq_kp_id
       LEFT JOIN kp_mastery km ON km.kp_id = p.prereq_kp_id AND km.user_id = ?
       WHERE p.kp_id = ?`,
    )
      .bind(user.id, kpId)
      .all<{ id: number; note: string; section_code: string; name: string; state: MasteryState }>(),
    listMemoryFacts(env, user.id, { includeAll: false, kpIds: [kpId] }),
  ]);

  const state: MasteryState = mastery?.state ?? (mistakesRes.results.length > 0 ? 'learning' : 'unlearned');
  const elapsedHours = hoursBetween(mastery?.first_independent_at);
  const dueRetest =
    state === 'consolidating' &&
    mastery?.first_independent_variant_id != null &&
    elapsedHours !== null &&
    elapsedHours >= 24;

  const latestByVariant = new Map<number, (typeof attemptsRes.results)[number]>();
  for (const a of attemptsRes.results) {
    if (!latestByVariant.has(a.variant_id)) latestByVariant.set(a.variant_id, a);
  }

  return json({
    knowledge_point: kp,
    mastery: {
      state,
      consecutive_independent: mastery?.consecutive_independent ?? 0,
      first_independent_variant_id: mastery?.first_independent_variant_id ?? null,
      first_independent_at: mastery?.first_independent_at ?? null,
      last_attempt_at: mastery?.last_attempt_at ?? null,
      next_review_at: mastery?.next_review_at ?? null,
      due_retest: dueRetest,
      hours_since_first: elapsedHours !== null ? Math.floor(elapsedHours) : null,
    },
    events: eventsRes.results.map((e) => ({
      ...e,
      meta: (() => {
        try {
          return JSON.parse(e.meta || '{}');
        } catch {
          return {};
        }
      })(),
    })),
    mistakes: mistakesRes.results.map((m) => ({
      ...m,
      error_causes: (() => {
        try {
          return JSON.parse(m.error_causes || '[]') as string[];
        } catch {
          return [];
        }
      })(),
    })),
    variants: variantsRes.results.map((v) => ({
      ...v,
      has_video: Boolean(v.has_video),
      last_attempt: latestByVariant.get(v.id) ?? null,
    })),
    textbook_entries: textbookEntries,
    prerequisites: prereqsRes.results,
    memory_facts: kpMemoryFacts.filter((f) => f.kp_id === kpId || f.confidence === 'pinned').slice(0, 6),
  });
};
