import type { Env } from './lib';
import { findOwnJob, jobView, type AiJob, type JobView } from './jobs';

export type PaperStatus = 'uploaded' | 'segmenting' | 'awaiting_selection' | 'done' | 'failed';

export interface PaperImportRow {
  id: number;
  user_id: number;
  title: string;
  status: PaperStatus;
  page_count: number;
  created_at: string;
  updated_at: string;
}

export interface PaperPageRow {
  id: number;
  paper_id: number;
  user_id: number;
  page_no: number;
  r2_key: string;
  normalized_r2_key: string | null;
  rotation: number;
  width: number | null;
  height: number | null;
  content_type: string;
}

export interface PaperCandidateRow {
  id: number;
  paper_id: number;
  page_id: number;
  user_id: number;
  label: string;
  bbox: string;
  crop_r2_key: string;
  suspected_wrong: number;
  wrong_evidence: string;
  continues_next: number;
  mistake_id: number | null;
}

export interface PaperDetail {
  paper: PaperImportRow;
  pages: {
    id: number;
    page_no: number;
    rotation: number;
    width: number | null;
    height: number | null;
  }[];
  candidates: {
    id: number;
    page_id: number;
    label: string;
    bbox: number[];
    suspected_wrong: boolean;
    wrong_evidence: string;
    continues_next: boolean;
    mistake_id: number | null;
  }[];
  job: JobView | null;
}

function parseBbox(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : [];
  } catch {
    return [];
  }
}

export async function findOwnPaper(env: Env, userId: number, paperId: number): Promise<PaperDetail | null> {
  if (!Number.isInteger(paperId) || paperId <= 0) return null;
  const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
    .bind(paperId, userId)
    .first<PaperImportRow>();
  if (!paper) return null;

  const [pagesRes, candidatesRes, job] = await Promise.all([
    env.DB.prepare(
      'SELECT id, page_no, rotation, width, height FROM paper_pages WHERE paper_id = ? AND user_id = ? ORDER BY page_no, id',
    )
      .bind(paperId, userId)
      .all<{ id: number; page_no: number; rotation: number; width: number | null; height: number | null }>(),
    env.DB.prepare(
      `SELECT id, page_id, label, bbox, suspected_wrong, wrong_evidence, continues_next, mistake_id
       FROM paper_candidates WHERE paper_id = ? AND user_id = ? ORDER BY page_id, id`,
    )
      .bind(paperId, userId)
      .all<Omit<PaperCandidateRow, 'paper_id' | 'user_id' | 'crop_r2_key'>>(),
    env.DB.prepare(
      `SELECT id, user_id, mistake_id, paper_id, kind, status, stage, progress, attempts, stage_log,
              result, error, claimed_at, finished_at, created_at, updated_at
       FROM ai_jobs WHERE user_id = ? AND paper_id = ? AND kind = 'segment'
       ORDER BY id DESC LIMIT 1`,
    )
      .bind(userId, paperId)
      .first<AiJob>(),
  ]);

  return {
    paper,
    pages: pagesRes.results,
    candidates: candidatesRes.results.map((c) => ({
      id: c.id,
      page_id: c.page_id,
      label: c.label,
      bbox: parseBbox(c.bbox),
      suspected_wrong: Boolean(c.suspected_wrong),
      wrong_evidence: c.wrong_evidence,
      continues_next: Boolean(c.continues_next),
      mistake_id: c.mistake_id,
    })),
    job: job ? jobView(job) : null,
  };
}

export async function createSegmentJob(
  env: Env,
  userId: number,
  paperId: number,
): Promise<{ job: AiJob; created: boolean } | null> {
  const active = await env.DB.prepare(
    `SELECT id, user_id, mistake_id, paper_id, kind, status, stage, progress, attempts, stage_log,
            result, error, claimed_at, finished_at, created_at, updated_at
     FROM ai_jobs
     WHERE user_id = ? AND paper_id = ? AND kind = 'segment' AND status IN ('pending', 'processing')
     ORDER BY id DESC LIMIT 1`,
  )
    .bind(userId, paperId)
    .first<AiJob>();
  if (active) return { job: active, created: false };

  const inserted = await env.DB.prepare(
    `INSERT INTO ai_jobs (user_id, paper_id, kind, status) VALUES (?, ?, 'segment', 'pending')`,
  )
    .bind(userId, paperId)
    .run();
  const job = await findOwnJob(env, userId, Number(inserted.meta.last_row_id));
  return job ? { job, created: true } : null;
}
