import type { Env } from './lib';

export const MAX_JOB_RESULT_CHARS = 50_000;

export const JOB_STATUSES = ['pending', 'processing', 'done', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_KINDS = [
  'transcribe',
  'solve',
  'segment',
  'ocr',
  'explain',
  'generate_variant',
  'explain_variant',
  'consolidate_memory',
] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export type UserJobKind = 'transcribe' | 'solve';

export function parseJobKind(value: unknown): UserJobKind | null {
  if (value === undefined || value === null || value === '') return 'solve';
  if (value === 'transcribe' || value === 'ocr') return 'transcribe';
  if (value === 'solve' || value === 'explain') return 'solve';
  return null;
}

export function kindsFor(kind: UserJobKind): readonly [JobKind, JobKind] {
  return kind === 'transcribe' ? ['transcribe', 'ocr'] : ['solve', 'explain'];
}

export interface AiJob {
  id: number;
  user_id: number;
  mistake_id: number | null;
  paper_id: number | null;
  kp_id: number | null;
  variant_id: number | null;
  kind: string;
  status: JobStatus;
  stage: string;
  progress: number;
  attempts: number;
  stage_log: string;
  request_meta: string;
  claim_token: string;
  stem_version: number | null;
  result: string;
  error: string;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobView {
  id: number;
  mistake_id: number | null;
  paper_id: number | null;
  kp_id: number | null;
  variant_id: number | null;
  kind: string;
  status: JobStatus;
  stage: string;
  progress: number;
  stem_version: number | null;
  is_stale?: boolean;
  result: string;
  error: string;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AgentJobView extends JobView {
  claim_token: string;
}

const JOB_FIELDS = `id, user_id, mistake_id, paper_id, kp_id, variant_id, kind, status, stage, progress, attempts, stage_log, request_meta, claim_token, stem_version, result, error, claimed_at, finished_at, created_at, updated_at`;

export function jobView(job: AiJob, extra?: { is_stale?: boolean }): JobView {
  return {
    id: job.id,
    mistake_id: job.mistake_id,
    paper_id: job.paper_id,
    kp_id: job.kp_id ?? null,
    variant_id: job.variant_id ?? null,
    kind: job.kind,
    status: job.status,
    stage: job.stage ?? '',
    progress: typeof job.progress === 'number' ? job.progress : 0,
    stem_version: job.stem_version ?? null,
    ...(extra?.is_stale ? { is_stale: true } : {}),
    result: job.result,
    error: job.error,
    claimed_at: job.claimed_at,
    finished_at: job.finished_at,
    created_at: job.created_at,
    updated_at: job.updated_at,
  };
}

export function agentJobView(job: AiJob): AgentJobView {
  return {
    ...jobView(job),
    claim_token: job.claim_token ?? '',
  };
}

export function readClaimToken(
  request: Request,
  body?: Record<string, unknown> | null,
  form?: FormData | null,
): string {
  const fromHeader = request.headers.get('x-claim-token') || request.headers.get('x-job-claim-token');
  if (fromHeader && fromHeader.trim()) return fromHeader.trim();
  if (body && typeof body.claim_token === 'string' && body.claim_token.trim()) {
    return body.claim_token.trim();
  }
  if (form) {
    const f = form.get('claim_token');
    if (typeof f === 'string' && f.trim()) return f.trim();
  }
  try {
    const q = new URL(request.url).searchParams.get('claim_token');
    if (q && q.trim()) return q.trim();
  } catch {
    // ignore malformed URL
  }
  return '';
}

export function isJobStaleForMistake(job: AiJob, currentStemVersion: number): boolean {
  const isSolve = job.kind === 'solve' || job.kind === 'explain';
  if (!isSolve) return false;
  if (job.stem_version != null) {
    return job.stem_version !== currentStemVersion;
  }
  return currentStemVersion > 1;
}

export async function latestJob(env: Env, userId: number, mistakeId: number, kind: UserJobKind): Promise<AiJob | null> {
  const [k1, k2] = kindsFor(kind);
  return (
    (await env.DB.prepare(
      `SELECT ${JOB_FIELDS} FROM ai_jobs WHERE user_id = ? AND mistake_id = ? AND kind IN (?, ?)
       ORDER BY id DESC LIMIT 1`,
    )
      .bind(userId, mistakeId, k1, k2)
      .first<AiJob>()) ?? null
  );
}

export async function findOwnJob(env: Env, userId: number, jobId: number): Promise<AiJob | null> {
  if (!Number.isInteger(jobId) || jobId <= 0) return null;
  return (
    (await env.DB.prepare(`SELECT ${JOB_FIELDS} FROM ai_jobs WHERE id = ? AND user_id = ?`)
      .bind(jobId, userId)
      .first<AiJob>()) ?? null
  );
}

export async function findJobById(env: Env, jobId: number): Promise<AiJob | null> {
  if (!Number.isInteger(jobId) || jobId <= 0) return null;
  return (
    (await env.DB.prepare(`SELECT ${JOB_FIELDS} FROM ai_jobs WHERE id = ?`).bind(jobId).first<AiJob>()) ?? null
  );
}

/** worker 处理中的任务；校验当前领取凭据 claim_token，避免超时重领后旧 worker 继续操作。 */
export async function findProcessingJob(env: Env, jobId: number, claimToken?: string): Promise<AiJob | null> {
  if (!Number.isInteger(jobId) || jobId <= 0) return null;
  const job = await env.DB.prepare(`SELECT ${JOB_FIELDS} FROM ai_jobs WHERE id = ? AND status = 'processing'`)
    .bind(jobId)
    .first<AiJob>();
  if (!job) return null;
  if (job.claim_token) {
    if (!claimToken || claimToken !== job.claim_token) return null;
  }
  return job;
}

export async function createJob(
  env: Env,
  userId: number,
  mistakeId: number,
  kind: UserJobKind,
  explicitStemVersion?: number,
): Promise<{ job: AiJob; created: boolean } | null> {
  const [k1, k2] = kindsFor(kind);
  let stemVersion: number | null = null;
  if (kind === 'solve') {
    if (typeof explicitStemVersion === 'number' && Number.isInteger(explicitStemVersion) && explicitStemVersion > 0) {
      stemVersion = explicitStemVersion;
    } else {
      const m = await env.DB.prepare('SELECT stem_version FROM mistakes WHERE id = ? AND user_id = ?')
        .bind(mistakeId, userId)
        .first<{ stem_version: number }>();
      stemVersion = m?.stem_version ?? 1;
    }
  }

  const active =
    kind === 'solve'
      ? await env.DB.prepare(
          `SELECT ${JOB_FIELDS} FROM ai_jobs
           WHERE user_id = ? AND mistake_id = ? AND kind IN (?, ?) AND status IN ('pending', 'processing')
             AND stem_version = ?
           ORDER BY id DESC LIMIT 1`,
        )
          .bind(userId, mistakeId, k1, k2, stemVersion)
          .first<AiJob>()
      : await env.DB.prepare(
          `SELECT ${JOB_FIELDS} FROM ai_jobs
           WHERE user_id = ? AND mistake_id = ? AND kind IN (?, ?) AND status IN ('pending', 'processing')
           ORDER BY id DESC LIMIT 1`,
        )
          .bind(userId, mistakeId, k1, k2)
          .first<AiJob>();

  if (active) return { job: active, created: false };

  const inserted = await env.DB.prepare(
    `INSERT INTO ai_jobs (user_id, mistake_id, kind, status, stem_version) VALUES (?, ?, ?, 'pending', ?)`,
  )
    .bind(userId, mistakeId, kind, stemVersion)
    .run();
  const job = await findOwnJob(env, userId, Number(inserted.meta.last_row_id));
  return job ? { job, created: true } : null;
}

/** 原子领取最早的一条待处理任务，并签发本轮唯一 claim_token，避免旧 worker 跨轮次覆盖。 */
export async function claimNextJob(env: Env): Promise<AiJob | null> {
  await env.DB.prepare(
    `UPDATE ai_jobs
     SET status = 'pending', claimed_at = NULL, claim_token = '', error = 'worker 超时，任务已重新排队', updated_at = datetime('now')
     WHERE status = 'processing' AND claimed_at < datetime('now', '-5 minutes')`,
  ).run();

  const claimToken = crypto.randomUUID();
  return (
    (await env.DB.prepare(
      `UPDATE ai_jobs
       SET status = 'processing', error = '', stage = '', progress = 0, attempts = attempts + 1,
           claim_token = ?, claimed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = (
         SELECT id FROM ai_jobs WHERE status = 'pending' ORDER BY created_at, id LIMIT 1
       ) AND status = 'pending'
       RETURNING ${JOB_FIELDS}`,
    )
      .bind(claimToken)
      .first<AiJob>()) ?? null
  );
}

export async function reportProgress(
  env: Env,
  jobId: number,
  input: { stage?: unknown; progress?: unknown; log?: unknown },
  claimToken?: string,
): Promise<AiJob | null> {
  const current = await findProcessingJob(env, jobId, claimToken);
  if (!current) return null;

  const stage = typeof input.stage === 'string' ? input.stage.trim().slice(0, 40) : current.stage;
  let progress = current.progress;
  if (typeof input.progress === 'number' && Number.isFinite(input.progress)) {
    progress = Math.max(0, Math.min(100, Math.round(input.progress)));
  }

  let stageLogStr = current.stage_log || '[]';
  if (input.log && typeof input.log === 'object' && !Array.isArray(input.log)) {
    let logs: unknown[] = [];
    try {
      const parsed = JSON.parse(stageLogStr);
      if (Array.isArray(parsed)) logs = parsed;
    } catch {
      logs = [];
    }
    logs.push({ ...(input.log as Record<string, unknown>), at: new Date().toISOString() });
    stageLogStr = JSON.stringify(logs.slice(-50));
  }

  return (
    (await env.DB.prepare(
      `UPDATE ai_jobs
       SET stage = ?, progress = ?, stage_log = ?, claimed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?)
       RETURNING ${JOB_FIELDS}`,
    )
      .bind(stage, progress, stageLogStr, jobId, current.claim_token)
      .first<AiJob>()) ?? null
  );
}

export async function finishJob(
  env: Env,
  jobId: number,
  status: 'done' | 'failed',
  result: string,
  error: string,
  claimToken?: string,
): Promise<AiJob | null> {
  const current = await findProcessingJob(env, jobId, claimToken);
  if (!current) return null;
  if (status === 'done' && result.length > MAX_JOB_RESULT_CHARS) {
    return null;
  }
  return (
    (await env.DB.prepare(
      `UPDATE ai_jobs
       SET status = ?, result = ?, error = ?, progress = CASE WHEN ? = 'done' THEN 100 ELSE progress END,
           finished_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?)
       RETURNING ${JOB_FIELDS}`,
    )
      .bind(status, result, error.slice(0, 2_000), status, jobId, current.claim_token)
      .first<AiJob>()) ?? null
  );
}
