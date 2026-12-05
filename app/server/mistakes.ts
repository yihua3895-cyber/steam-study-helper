import { ERROR_CAUSES, STATUSES, str, type Env } from './lib';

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
  created_at: string;
  updated_at: string;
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
  const { results } = await env.DB.prepare('SELECT id, chapter, name FROM knowledge_points ORDER BY id').all<{
    id: number;
    chapter: string;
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

/** 给当前用户的错题附上知识点和图片 id。 */
export async function loadMistakes(env: Env, userId: number, rows: MistakeRow[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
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
  const kpRows = kps.results as { mistake_id: number; id: number; chapter: string; name: string }[];
  const imgRows = imgs.results as { id: number; mistake_id: number }[];
  return rows.map((r) => ({
    ...r,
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
