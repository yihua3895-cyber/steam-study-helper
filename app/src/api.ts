export type Status = 'todo' | 'corrected' | 'review';

export const STATUS_LABEL: Record<Status, string> = {
  todo: '待订正',
  corrected: '已订正',
  review: '待复习',
};

export type PipelineState = 'manual' | 'transcribing' | 'needs_review' | 'solving' | 'ready' | 'failed';

export const PIPELINE_STATE_LABEL: Record<PipelineState, string> = {
  manual: '手动录入',
  transcribing: '识别中',
  needs_review: '待核对',
  solving: '解题中',
  ready: '已完成',
  failed: '处理失败',
};

export const ERROR_CAUSES = ['概念不清', '审题错误', '方法不会', '计算错误', '粗心'] as const;

export interface User {
  id: number;
  username: string;
  nickname: string;
}

export interface KnowledgePoint {
  id: number;
  chapter: string;
  name: string;
}

export interface AiCheck {
  claim: string;
  result: string;
  ok: boolean;
}

export interface AnswerConflict {
  printed: string;
  agent: string;
  note: string;
}

export interface AiMeta {
  transcribe?: {
    printed_answer?: string;
    uncertain?: string[];
    is_multi_question?: boolean;
  };
  solve?: {
    checks?: AiCheck[];
    confidence?: 'high' | 'medium' | 'low';
    answer_conflict?: AnswerConflict;
    warnings?: string[];
  };
  last_failed_kind?: 'transcribe' | 'solve' | null;
}

export interface Mistake {
  id: number;
  source: string;
  stem: string;
  my_answer: string;
  correct_answer: string;
  error_causes: string[];
  error_note: string;
  correction: string;
  status: Status;
  pipeline_state: PipelineState;
  ai_meta: AiMeta;
  created_at: string;
  updated_at: string;
  knowledge_points: KnowledgePoint[];
  image_ids: number[];
}

export interface Profile {
  username: string;
  nickname: string;
  school: string;
  grade: string;
  class_name: string;
}

export interface Stats {
  total: number;
  counts: Record<Status, number>;
  topKnowledgePoints: (KnowledgePoint & { n: number })[];
}

export type AiJobStatus = 'pending' | 'processing' | 'done' | 'failed';
export type AiJobKind = 'transcribe' | 'solve' | 'segment' | 'ocr' | 'explain';

export type PaperStatus = 'uploaded' | 'segmenting' | 'awaiting_selection' | 'done' | 'failed';

export const PAPER_STATUS_LABEL: Record<PaperStatus, string> = {
  uploaded: '等待切题',
  segmenting: '正在切题',
  awaiting_selection: '待勾选错题',
  done: '已导入',
  failed: '切题失败',
};

export interface PaperImport {
  id: number;
  title: string;
  status: PaperStatus;
  page_count: number;
  created_at: string;
  updated_at: string;
}

export interface PaperPage {
  id: number;
  page_no: number;
  rotation: number;
  width: number | null;
  height: number | null;
}

export interface PaperCandidate {
  id: number;
  page_id: number;
  label: string;
  bbox: number[];
  suspected_wrong: boolean;
  wrong_evidence: string;
  continues_next: boolean;
  mistake_id: number | null;
}

export interface PaperDetail {
  paper: PaperImport;
  pages: PaperPage[];
  candidates: PaperCandidate[];
  job: AiJob | null;
}

export interface AiJob {
  id: number;
  mistake_id: number | null;
  paper_id?: number | null;
  kind: AiJobKind;
  status: AiJobStatus;
  stage: string;
  progress: number;
  result: string;
  error: string;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExplainStep {
  t: string;
  d: string;
  cap?: string;
  dur?: number;
}

export interface NumberLineInterval {
  from: number | null;
  to: number | null;
  left: 'open' | 'closed' | 'inf';
  right: 'open' | 'closed' | 'inf';
  row: number;
  label: string;
  accent?: boolean;
  seg: number;
}

export type ExplainVisual =
  | {
      kind: 'numberline';
      range: [number, number];
      ticks?: number[];
      intervals: NumberLineInterval[];
      note?: { text: string; seg: number };
    }
  | {
      kind: 'function';
      xr: [number, number];
      yr: [number, number];
      xl?: string;
      yl?: string;
      curves: { expr: string; label?: string; accent?: boolean; seg: number }[];
      points?: { x: number; y: number; label?: string; open?: boolean; accent?: boolean; seg: number }[];
      vlines?: { x: number; label?: string; seg: number }[];
      hlines?: { y: number; label?: string; seg: number }[];
      note?: { text: string; seg: number };
    };

export interface ExplainPageData {
  version: 1;
  title: string;
  type: 'choice' | 'fill' | 'solve';
  topic: string;
  summary: string;
  stem: string;
  ans: string;
  steps: ExplainStep[];
  visual?: ExplainVisual | null;
  isMock?: boolean;
}

/** 解析讲解任务结果；若为旧版纯文本则返回 null（由页面降级展示）。 */
export function parseExplainPage(result: string): ExplainPageData | null {
  try {
    const raw = JSON.parse(result) as Partial<ExplainPageData>;
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps) || raw.steps.length === 0) return null;
    const steps: ExplainStep[] = raw.steps
      .filter((s): s is ExplainStep => Boolean(s && typeof s.t === 'string' && typeof s.d === 'string'))
      .map((s) => ({
        t: s.t.trim(),
        d: s.d.trim(),
        cap: typeof s.cap === 'string' ? s.cap.trim() : undefined,
        dur: typeof s.dur === 'number' && s.dur >= 2 && s.dur <= 15 ? s.dur : undefined,
      }));
    if (steps.length === 0) return null;
    const type = raw.type === 'choice' || raw.type === 'fill' || raw.type === 'solve' ? raw.type : 'solve';
    return {
      version: 1,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '错题讲解',
      type,
      topic: typeof raw.topic === 'string' ? raw.topic.trim() : '',
      summary: typeof raw.summary === 'string' ? raw.summary.trim() : '',
      stem: typeof raw.stem === 'string' ? raw.stem.trim() : '',
      ans: typeof raw.ans === 'string' ? raw.ans.trim() : '',
      steps,
      visual: raw.visual && (raw.visual.kind === 'numberline' || raw.visual.kind === 'function') ? raw.visual : null,
      isMock: Boolean(raw.isMock),
    };
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** 未登录时由 AuthProvider 注册的回调，用于跳回登录页。 */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (json !== undefined) headers.set('content-type', 'application/json');
  const res = await fetch(`/api${path}`, {
    ...rest,
    headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized?.();
    throw new ApiError((data as { error?: string }).error ?? `请求失败（${res.status}）`, res.status);
  }
  return data as T;
}

export const imageUrl = (id: number) => `/api/images/${id}`;
export const candidateImageUrl = (paperId: number, cid: number) => `/api/papers/${paperId}/candidates/${cid}/image`;

export function formatDate(s: string) {
  // D1 的 datetime('now') 是 UTC，不带时区
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}
