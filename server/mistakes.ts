import { ERROR_CAUSES, STATUSES, str, type Env } from './lib';

export const PIPELINE_STATES = ['manual', 'transcribing', 'needs_review', 'solving', 'ready', 'failed'] as const;
export type PipelineState = (typeof PIPELINE_STATES)[number];

export interface MistakeInput {
  source: string;
  stem: string;
  my_answer: string;
  correct_answer: string;
  error_causes: string[];
  error_note: string;
  correction: string;
  status: (typeof STATUSES)[number];
  kp_ids: number[];
}

export interface MistakeRow {
  id: number;
  source: string;
  stem: string;
  my_answer: string;
  correct_answer: string;
  error_causes: string;
  error_note: string;
  correction: string;
  status: string;
  pipeline_state: string;
  ai_meta: string;
  paper_candidate_id: number | null;
  stem_version: number;
  created_at: string;
  updated_at: string;
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** 题目内容允许先留空：只拍照保存后，可以再用自动识别补全。 */
export function parseMistake(b: Record<string, unknown>): MistakeInput {
  const status = (STATUSES as readonly string[]).includes(b.status as string) ? (b.status as MistakeInput['status']) : 'todo';
  const causes = Array.isArray(b.error_causes)
    ? [...new Set(b.error_causes.filter((c): c is string => (ERROR_CAUSES as readonly string[]).includes(c as string)))]
    : [];
  const kpIds = Array.isArray(b.kp_ids)
    ? [...new Set(b.kp_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20)
    : [];
  return {
    source: str(b.source, 120).trim(),
    stem: str(b.stem).trim(),
    my_answer: str(b.my_answer, 2000).trim(),
    correct_answer: str(b.correct_answer, 2000).trim(),
    error_causes: causes,
    error_note: str(b.error_note, 1000).trim(),
    correction: str(b.correction).trim(),
    status,
    kp_ids: kpIds,
  };
}

export async function listKnowledgePoints(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT id, book, chapter, chapter_code, section_code, section_name, name
     FROM knowledge_points ORDER BY sort_order, id`,
  ).all<{
    id: number;
    book: string;
    chapter: string;
    chapter_code: string;
    section_code: string;
    section_name: string;
    name: string;
  }>();
  return results;
}

export async function setKnowledgePoints(env: Env, mistakeId: number, kpIds: number[]) {
  const stmts = [env.DB.prepare('DELETE FROM mistake_kps WHERE mistake_id = ?').bind(mistakeId)];
  for (const kp of kpIds) {
    stmts.push(
      env.DB.prepare('INSERT OR IGNORE INTO mistake_kps (mistake_id, kp_id) SELECT ?, id FROM knowledge_points WHERE id = ?').bind(
        mistakeId,
        kp,
      ),
    );
  }
  await env.DB.batch(stmts);
}

/** 给当前用户的错题附上知识点和图片 id；按每批 50 条分批查询，避免触发 D1 单句 100 绑定参数上限。 */
export async function loadMistakes(env: Env, userId: number, rows: MistakeRow[]) {
  if (rows.length === 0) return [];
  const kpRows: { mistake_id: number; id: number; chapter: string; name: string }[] = [];
  const imgRows: { id: number; mistake_id: number }[] = [];
  const CHUNK_SIZE = 50;

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const ids = rows.slice(i, i + CHUNK_SIZE).map((r) => r.id);
    const marks = ids.map(() => '?').join(',');
    const [kps, imgs] = await env.DB.batch([
      env.DB.prepare(
        `SELECT mk.mistake_id, k.id, k.chapter, k.name FROM mistake_kps mk JOIN knowledge_points k ON k.id = mk.kp_id
         WHERE mk.mistake_id IN (${marks}) ORDER BY k.id`,
      ).bind(...ids),
      env.DB.prepare(`SELECT id, mistake_id FROM mistake_images WHERE user_id = ? AND mistake_id IN (${marks}) ORDER BY id`).bind(
        userId,
        ...ids,
      ),
    ]);
    kpRows.push(...(kps.results as typeof kpRows));
    imgRows.push(...(imgs.results as typeof imgRows));
  }

  return rows.map((r) => ({
    ...r,
    pipeline_state: (PIPELINE_STATES as readonly string[]).includes(r.pipeline_state)
      ? (r.pipeline_state as PipelineState)
      : 'manual',
    ai_meta: parseJsonObject(r.ai_meta),
    error_causes: JSON.parse(r.error_causes || '[]') as string[],
    knowledge_points: kpRows.filter((k) => k.mistake_id === r.id).map(({ id, chapter, name }) => ({ id, chapter, name })),
    image_ids: imgRows.filter((i) => i.mistake_id === r.id).map((i) => i.id),
  }));
}

export async function findOwnMistake(env: Env, userId: number, id: number) {
  if (!Number.isInteger(id)) return null;
  const row = await env.DB.prepare('SELECT * FROM mistakes WHERE id = ? AND user_id = ?').bind(id, userId).first<MistakeRow>();
  if (!row) return null;
  return (await loadMistakes(env, userId, [row]))[0];
}
