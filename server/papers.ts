import { ERROR_CAUSES, type Env } from './lib';
import { findOwnJob, jobView, type AiJob, type JobView } from './jobs';

export type PaperStatus = 'uploaded' | 'segmenting' | 'awaiting_selection' | 'done' | 'failed';

export interface PaperImportRow {
  id: number;
  user_id: number;
  title: string;
  status: PaperStatus;
  page_count: number;
  split_subquestions?: number;
  default_error_causes?: string;
  default_error_note?: string;
  created_at: string;
  updated_at: string;
}

export interface PaperImportView {
  id: number;
  user_id: number;
  title: string;
  status: PaperStatus;
  page_count: number;
  split_subquestions: boolean;
  default_error_causes: string[];
  default_error_note: string;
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
  parent_label?: string;
  sub_label?: string;
  preview_stem?: string;
  bbox: string;
  crop_r2_key: string;
  parent_crop_r2_key?: string | null;
  suspected_wrong: number;
  wrong_evidence: string;
  continues_next: number;
  mistake_id: number | null;
}

export interface PaperDetail {
  paper: PaperImportView;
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
    parent_label: string;
    sub_label: string;
    preview_stem: string;
    has_parent_image: boolean;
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

export function parseErrorCausesJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(parsed.filter((c): c is string => (ERROR_CAUSES as readonly string[]).includes(c as string))),
    ];
  } catch {
    return [];
  }
}

export function paperView(row: PaperImportRow): PaperImportView {
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    status: row.status,
    page_count: row.page_count,
    split_subquestions: row.split_subquestions === undefined ? true : Boolean(row.split_subquestions),
    default_error_causes: parseErrorCausesJson(row.default_error_causes),
    default_error_note: row.default_error_note ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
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
      `SELECT id, page_id, label, parent_label, sub_label, preview_stem, parent_crop_r2_key,
              bbox, suspected_wrong, wrong_evidence, continues_next, mistake_id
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
    paper: paperView(paper),
    pages: pagesRes.results,
    candidates: candidatesRes.results.map((c) => ({
      id: c.id,
      page_id: c.page_id,
      label: c.label,
      parent_label: c.parent_label ?? '',
      sub_label: c.sub_label ?? '',
      preview_stem: c.preview_stem ?? '',
      has_parent_image: Boolean(c.parent_crop_r2_key),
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
