import type { Env } from './lib';

export const JOB_STATUSES = ['pending', 'processing', 'done', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_KINDS = ['explain', 'ocr'] as const;
export type JobKind = (typeof JOB_KINDS)[number];

export function parseJobKind(value: unknown): JobKind | null {
  if (value === undefined || value === null || value === '') return 'explain';
  return (JOB_KINDS as readonly unknown[]).includes(value) ? (value as JobKind) : null;
}

export interface AiJob {
  id: number;
  user_id: number;
  mistake_id: number;
  kind: string;
  status: JobStatus;
  result: string;
  error: string;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobView {
  id: number;
  mistake_id: number;
  kind: string;
  status: JobStatus;
  result: string;
  error: string;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

const JOB_FIELDS = `id, user_id, mistake_id, kind, status, result, error, claimed_at, finished_at, created_at, updated_at`;

export function jobView(job: AiJob): JobView {
  return {
    id: job.id,
    mistake_id: job.mistake_id,
    kind: job.kind,
    status: job.status,
    result: job.result,
    error: job.error,
    claimed_at: job.claimed_at,
    finished_at: job.finished_at,
    created_at: job.created_at,
    updated_at: job.updated_at,
  };
}

export async function latestJob(env: Env, userId: number, mistakeId: number, kind: JobKind): Promise<AiJob | null> {
  return (
    (await env.DB.prepare(
      `SELECT ${JOB_FIELDS} FROM ai_jobs WHERE user_id = ? AND mistake_id = ? AND kind = ?
       ORDER BY id DESC LIMIT 1`,
    )
      .bind(userId, mistakeId, kind)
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
  kind: JobKind,
): Promise<{ job: AiJob; created: boolean } | null> {
  const active = await env.DB.prepare(
    `SELECT ${JOB_FIELDS} FROM ai_jobs
     WHERE user_id = ? AND mistake_id = ? AND kind = ? AND status IN ('pending', 'processing')
     ORDER BY id DESC LIMIT 1`,
  )
    .bind(userId, mistakeId, kind)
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
       SET status = 'processing', error = '', claimed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = (
         SELECT id FROM ai_jobs WHERE status = 'pending' ORDER BY created_at, id LIMIT 1
       ) AND status = 'pending'
       RETURNING ${JOB_FIELDS}`,
    ).first<AiJob>()) ?? null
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
       SET status = ?, result = ?, error = ?, finished_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ? AND status = 'processing'
       RETURNING ${JOB_FIELDS}`,
    )
      .bind(status, result.slice(0, 50_000), error.slice(0, 2_000), jobId)
      .first<AiJob>()) ?? null
  );
}
