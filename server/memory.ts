import { str, type Env } from './lib';

export type MemoryCategory = 'misconception' | 'habit' | 'strength';
export type MemoryConfidence = 'observing' | 'recurring' | 'pinned';
export type MemoryStatus = 'active' | 'resolved' | 'dismissed';

export interface MemoryEvidence {
  type: 'mistake' | 'attempt' | 'manual';
  id?: number;
  label: string;
}

export interface MemoryFactView {
  id: number;
  kp_id: number | null;
  chapter: string | null;
  section_code: string | null;
  kp_name: string | null;
  category: MemoryCategory;
  statement: string;
  evidence: MemoryEvidence[];
  seen_count: number;
  confidence: MemoryConfidence;
  status: MemoryStatus;
  origin: 'ai' | 'manual';
  created_at: string;
  updated_at: string;
}

export interface ProfileSynthesisView {
  summary_text: string;
  focus_points: string[];
  recent_wins: string[];
  last_consolidated_at: string | null;
  pending_l1_count: number;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function listMemoryFacts(
  env: Env,
  userId: number,
  opts: { includeAll?: boolean; kpIds?: number[] } = {},
): Promise<MemoryFactView[]> {
  const where = ['f.user_id = ?'];
  const args: (string | number)[] = [userId];
  if (!opts.includeAll) {
    where.push("f.status = 'active'");
  }
  if (opts.kpIds && opts.kpIds.length > 0) {
    const marks = opts.kpIds.map(() => '?').join(',');
    where.push(`(f.kp_id IN (${marks}) OR f.kp_id IS NULL OR f.confidence = 'pinned')`);
    args.push(...opts.kpIds);
  }

  const { results } = await env.DB.prepare(
    `SELECT f.*, k.chapter, k.section_code, k.name AS kp_name
     FROM learner_memory_facts f
     LEFT JOIN knowledge_points k ON k.id = f.kp_id
     WHERE ${where.join(' AND ')}
     ORDER BY CASE f.status WHEN 'active' THEN 0 WHEN 'resolved' THEN 1 ELSE 2 END,
              CASE f.confidence WHEN 'pinned' THEN 0 WHEN 'recurring' THEN 1 ELSE 2 END,
              f.seen_count DESC, f.updated_at DESC
     LIMIT 50`,
  )
    .bind(...args)
    .all<{
      id: number;
      kp_id: number | null;
      chapter: string | null;
      section_code: string | null;
      kp_name: string | null;
      category: MemoryCategory;
      statement: string;
      evidence_json: string;
      seen_count: number;
      confidence: MemoryConfidence;
      status: MemoryStatus;
      origin: 'ai' | 'manual';
      created_at: string;
      updated_at: string;
    }>();

  return results.map((r) => ({
    id: r.id,
    kp_id: r.kp_id,
    chapter: r.chapter,
    section_code: r.section_code,
    kp_name: r.kp_name,
    category: r.category,
    statement: r.statement,
    evidence: parseJson<MemoryEvidence[]>(r.evidence_json, []),
    seen_count: r.seen_count,
    confidence: r.confidence,
    status: r.status,
    origin: r.origin,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));
}

export async function getProfileSynthesis(env: Env, userId: number): Promise<ProfileSynthesisView> {
  const row = await env.DB.prepare('SELECT * FROM learner_profile_synthesis WHERE user_id = ?')
    .bind(userId)
    .first<{
      summary_text: string;
      focus_points_json: string;
      recent_wins_json: string;
      last_consolidated_at: string | null;
      pending_l1_count: number;
    }>();
  if (!row) {
    return {
      summary_text: '',
      focus_points: [],
      recent_wins: [],
      last_consolidated_at: null,
      pending_l1_count: 0,
    };
  }
  return {
    summary_text: row.summary_text || '',
    focus_points: parseJson<string[]>(row.focus_points_json, []),
    recent_wins: parseJson<string[]>(row.recent_wins_json, []),
    last_consolidated_at: row.last_consolidated_at,
    pending_l1_count: Number(row.pending_l1_count) || 0,
  };
}

export async function createManualMemoryFact(
  env: Env,
  userId: number,
  input: { statement: string; category?: unknown; kp_id?: unknown },
): Promise<MemoryFactView | null> {
  const statement = str(input.statement, 240).trim();
  if (!statement) return null;
  const category: MemoryCategory =
    input.category === 'habit' || input.category === 'strength' || input.category === 'misconception'
      ? input.category
      : 'habit';
  const kpId = Number(input.kp_id);
  const validKpId = Number.isInteger(kpId) && kpId > 0 ? kpId : null;
  const evidence: MemoryEvidence[] = [{ type: 'manual', label: '我手动添加的提醒' }];

  const res = await env.DB.prepare(
    `INSERT INTO learner_memory_facts
      (user_id, kp_id, category, statement, evidence_json, seen_count, confidence, status, origin)
     VALUES (?, ?, ?, ?, ?, 1, 'pinned', 'active', 'manual')`,
  )
    .bind(userId, validKpId, category, statement, JSON.stringify(evidence))
    .run();

  const id = Number(res.meta.last_row_id);
  const all = await listMemoryFacts(env, userId, { includeAll: true });
  return all.find((f) => f.id === id) ?? null;
}

export async function updateMemoryFact(
  env: Env,
  userId: number,
  factId: number,
  patch: { statement?: unknown; confidence?: unknown; status?: unknown },
): Promise<MemoryFactView | null> {
  const existing = await env.DB.prepare('SELECT id FROM learner_memory_facts WHERE id = ? AND user_id = ?')
    .bind(factId, userId)
    .first<{ id: number }>();
  if (!existing) return null;

  const sets: string[] = [];
  const args: (string | number)[] = [];

  if (typeof patch.statement === 'string' && patch.statement.trim()) {
    sets.push('statement = ?');
    args.push(patch.statement.trim().slice(0, 240));
  }
  if (patch.confidence === 'observing' || patch.confidence === 'recurring' || patch.confidence === 'pinned') {
    sets.push('confidence = ?');
    args.push(patch.confidence);
  }
  if (patch.status === 'active' || patch.status === 'resolved' || patch.status === 'dismissed') {
    sets.push('status = ?');
    args.push(patch.status);
  }

  if (sets.length > 0) {
    sets.push("updated_at = datetime('now')");
    await env.DB.prepare(`UPDATE learner_memory_facts SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`)
      .bind(...args, factId, userId)
      .run();
  }

  const all = await listMemoryFacts(env, userId, { includeAll: true });
  return all.find((f) => f.id === factId) ?? null;
}

export async function enqueueMemoryConsolidation(env: Env, userId: number): Promise<number | null> {
  const active = await env.DB.prepare(
    `SELECT id FROM ai_jobs
     WHERE user_id = ? AND kind = 'consolidate_memory' AND status IN ('pending', 'processing')
     ORDER BY id DESC LIMIT 1`,
  )
    .bind(userId)
    .first<{ id: number }>();
  if (active) return active.id;

  const inserted = await env.DB.prepare(
    `INSERT INTO ai_jobs (user_id, kind, status) VALUES (?, 'consolidate_memory', 'pending')`,
  )
    .bind(userId)
    .run();
  return Number(inserted.meta.last_row_id) || null;
}

/** 每累计新增 3 条 L1 痕迹（错题或变式练习），自动异步触发一次记忆整理。 */
export async function bumpPendingL1AndMaybeConsolidate(env: Env, userId: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO learner_profile_synthesis (user_id, pending_l1_count, updated_at)
     VALUES (?, 1, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       pending_l1_count = pending_l1_count + 1,
       updated_at = datetime('now')`,
  )
    .bind(userId)
    .run();

  const row = await env.DB.prepare('SELECT pending_l1_count FROM learner_profile_synthesis WHERE user_id = ?')
    .bind(userId)
    .first<{ pending_l1_count: number }>();

  if ((row?.pending_l1_count ?? 0) >= 3) {
    await enqueueMemoryConsolidation(env, userId);
    await env.DB.prepare(
      `UPDATE learner_profile_synthesis SET pending_l1_count = 0, updated_at = datetime('now') WHERE user_id = ?`,
    )
      .bind(userId)
      .run();
  }
}

export async function applyConsolidationOutputs(env: Env, userId: number, rawResult: string): Promise<void> {
  const parsed = parseJson<Record<string, unknown>>(rawResult, {});
  const ops = Array.isArray(parsed.operations) ? parsed.operations : [];

  for (const rawOp of ops) {
    if (!rawOp || typeof rawOp !== 'object') continue;
    const op = rawOp as Record<string, unknown>;
    const action = op.action;

    if (action === 'add') {
      const statement = str(op.statement, 240).trim();
      if (!statement) continue;
      const category: MemoryCategory =
        op.category === 'habit' || op.category === 'strength' || op.category === 'misconception'
          ? op.category
          : 'misconception';
      const kpId = Number(op.kp_id);
      const validKpId = Number.isInteger(kpId) && kpId > 0 ? kpId : null;
      const ev = Array.isArray(op.evidence) ? op.evidence.slice(0, 6) : [];
      const seenCount = Math.max(1, ev.length);
      // 克制断言（Hedged Claims）：单次出现为 observing，跨 ≥2 证据才升 recurring
      const confidence: MemoryConfidence = seenCount >= 2 ? 'recurring' : 'observing';
      await env.DB.prepare(
        `INSERT INTO learner_memory_facts
          (user_id, kp_id, category, statement, evidence_json, seen_count, confidence, status, origin)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 'ai')`,
      )
        .bind(userId, validKpId, category, statement, JSON.stringify(ev), seenCount, confidence)
        .run();
    } else if (action === 'merge') {
      const factId = Number(op.fact_id);
      if (!Number.isInteger(factId) || factId <= 0) continue;
      const cur = await env.DB.prepare(
        'SELECT id, statement, evidence_json, seen_count, confidence FROM learner_memory_facts WHERE id = ? AND user_id = ?',
      )
        .bind(factId, userId)
        .first<{ id: number; statement: string; evidence_json: string; seen_count: number; confidence: MemoryConfidence }>();
      if (!cur) continue;
      const prevEv = parseJson<MemoryEvidence[]>(cur.evidence_json, []);
      const addEv = Array.isArray(op.evidence) ? (op.evidence as MemoryEvidence[]) : [];
      const mergedEv = [...prevEv];
      for (const item of addEv) {
        if (item && typeof item.label === 'string' && !mergedEv.some((e) => e.type === item.type && e.id === item.id)) {
          mergedEv.push(item);
        }
      }
      const nextCount = Math.max(cur.seen_count + 1, mergedEv.length);
      const nextConf: MemoryConfidence = cur.confidence === 'pinned' ? 'pinned' : nextCount >= 2 ? 'recurring' : 'observing';
      const nextStmt = typeof op.statement === 'string' && op.statement.trim() ? op.statement.trim().slice(0, 240) : cur.statement;
      await env.DB.prepare(
        `UPDATE learner_memory_facts
         SET statement = ?, evidence_json = ?, seen_count = ?, confidence = ?, status = 'active', updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
      )
        .bind(nextStmt, JSON.stringify(mergedEv.slice(-10)), nextCount, nextConf, factId, userId)
        .run();
    } else if (action === 'resolve') {
      const factId = Number(op.fact_id);
      if (!Number.isInteger(factId) || factId <= 0) continue;
      await env.DB.prepare(
        `UPDATE learner_memory_facts
         SET status = 'resolved', updated_at = datetime('now')
         WHERE id = ? AND user_id = ? AND confidence != 'pinned'`,
      )
        .bind(factId, userId)
        .run();
    }
  }

  const synthesis =
    parsed.synthesis && typeof parsed.synthesis === 'object' ? (parsed.synthesis as Record<string, unknown>) : null;
  if (synthesis) {
    const summaryText = str(synthesis.summary_text, 600).trim();
    const focusPoints = Array.isArray(synthesis.focus_points)
      ? synthesis.focus_points.filter((x): x is string => typeof x === 'string').slice(0, 5)
      : [];
    const recentWins = Array.isArray(synthesis.recent_wins)
      ? synthesis.recent_wins.filter((x): x is string => typeof x === 'string').slice(0, 5)
      : [];

    await env.DB.prepare(
      `INSERT INTO learner_profile_synthesis
        (user_id, summary_text, focus_points_json, recent_wins_json, last_consolidated_at, pending_l1_count, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'), 0, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         summary_text = excluded.summary_text,
         focus_points_json = excluded.focus_points_json,
         recent_wins_json = excluded.recent_wins_json,
         last_consolidated_at = datetime('now'),
         pending_l1_count = 0,
         updated_at = datetime('now')`,
    )
      .bind(userId, summaryText, JSON.stringify(focusPoints), JSON.stringify(recentWins))
      .run();
  }
}
