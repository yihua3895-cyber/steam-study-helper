import type { Env } from './lib';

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
  result: string;
  error: string;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

const JOB_FIELDS = `id, user_id, mistake_id, paper_id, kp_id, variant_id, kind, status, stage, progress, attempts, stage_log, result, error, claimed_at, finished_at, created_at, updated_at`;

export function jobView(job: AiJob): JobView {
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
    result: job.result,
    error: job.error,
    claimed_at: job.claimed_at,
    finished_at: job.finished_at,
    created_at: job.created_at,
    updated_at: job.updated_at,
  };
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

/** worker 处理中的任务；用于限制 worker 只能读取当前任务的数据。 */
export async function findProcessingJob(env: Env, jobId: number): Promise<AiJob | null> {
  if (!Number.isInteger(jobId) || jobId <= 0) return null;
  return (
    (await env.DB.prepare(`SELECT ${JOB_FIELDS} FROM ai_jobs WHERE id = ? AND status = 'processing'`)
      .bind(jobId)
      .first<AiJob>()) ?? null
  );
}

export async function createJob(
  env: Env,
  userId: number,
  mistakeId: number,
  kind: UserJobKind,
): Promise<{ job: AiJob; created: boolean } | null> {
  const [k1, k2] = kindsFor(kind);
  const active = await env.DB.prepare(
    `SELECT ${JOB_FIELDS} FROM ai_jobs
     WHERE user_id = ? AND mistake_id = ? AND kind IN (?, ?) AND status IN ('pending', 'processing')
     ORDER BY id DESC LIMIT 1`,
  )
    .bind(userId, mistakeId, k1, k2)
    .first<AiJob>();
  if (active) return { job: active, created: false };

  const inserted = await env.DB.prepare(`INSERT INTO ai_jobs (user_id, mistake_id, kind, status) VALUES (?, ?, ?, 'pending')`)
    .bind(userId, mistakeId, kind)
    .run();
  const job = await findOwnJob(env, userId, Number(inserted.meta.last_row_id));
  return job ? { job, created: true } : null;
}

/** 原子领取最早的一条待处理任务，避免多个 worker 重复处理同一条。 */
export async function claimNextJob(env: Env): Promise<AiJob | null> {
  await env.DB.prepare(
    `UPDATE ai_jobs
     SET status = 'pending', claimed_at = NULL, error = 'worker 超时，任务已重新排队', updated_at = datetime('now')
     WHERE status = 'processing' AND claimed_at < datetime('now', '-5 minutes')`,
  ).run();

  return (
    (await env.DB.prepare(
      `UPDATE ai_jobs
       SET status = 'processing', error = '', stage = '', progress = 0, attempts = attempts + 1,
           claimed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = (
         SELECT id FROM ai_jobs WHERE status = 'pending' ORDER BY created_at, id LIMIT 1
       ) AND status = 'pending'
       RETURNING ${JOB_FIELDS}`,
    ).first<AiJob>()) ?? null
  );
}

export async function reportProgress(
  env: Env,
  jobId: number,
  input: { stage?: unknown; progress?: unknown; log?: unknown },
): Promise<AiJob | null> {
  const current = await findProcessingJob(env, jobId);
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
       WHERE id = ? AND status = 'processing'
       RETURNING ${JOB_FIELDS}`,
    )
      .bind(stage, progress, stageLogStr, jobId)
      .first<AiJob>()) ?? null
  );
}

export async function finishJob(
  env: Env,
  jobId: number,
  status: 'done' | 'failed',
  result: string,
  error: string,
): Promise<AiJob | null> {
  return (
    (await env.DB.prepare(
      `UPDATE ai_jobs
       SET status = ?, result = ?, error = ?, progress = CASE WHEN ? = 'done' THEN 100 ELSE progress END,
           finished_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ? AND status = 'processing'
       RETURNING ${JOB_FIELDS}`,
    )
      .bind(status, result.slice(0, 50_000), error.slice(0, 2_000), status, jobId)
      .first<AiJob>()) ?? null
  );
}
