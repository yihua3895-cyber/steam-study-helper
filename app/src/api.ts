export type Status = 'todo' | 'corrected' | 'review';

export const STATUS_LABEL: Record<Status, string> = {
  todo: '待订正',
  corrected: '已订正',
  review: '待复习',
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
  created_at: string;
  updated_at: string;
  knowledge_points: KnowledgePoint[];
  image_ids: number[];
}

export interface MistakeInput {
  source: string;
  stem: string;
  my_answer: string;
  correct_answer: string;
  error_causes: string[];
  error_note: string;
  correction: string;
  status: Status;
  kp_ids: number[];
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

export interface AiJob {
  id: number;
  mistake_id: number;
  kind: string;
  status: AiJobStatus;
  result: string;
  error: string;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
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

export function formatDate(s: string) {
  // D1 的 datetime('now') 是 UTC，不带时区
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}
