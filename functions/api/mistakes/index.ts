import { json, readJson, requireUser, STATUSES, type Handler } from '../../../server/lib';
import {
  findOwnMistake,
  loadMistakes,
  parseMistake,
  PIPELINE_STATES,
  setKnowledgePoints,
  type MistakeRow,
} from '../../../server/mistakes';
import { ensureLearningOnMistake } from '../../../server/archive';
import { bumpPendingL1AndMaybeConsolidate } from '../../../server/memory';
import { matchMistakeToAssignments } from '../../../server/teacher';

export const onRequestGet: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const url = new URL(request.url);
  const where = ['m.user_id = ?'];
  const args: (string | number)[] = [user.id];

  const status = url.searchParams.get('status');
  if (status && (STATUSES as readonly string[]).includes(status)) {
    where.push('m.status = ?');
    args.push(status);
  }
  const state = url.searchParams.get('state');
  if (state && (PIPELINE_STATES as readonly string[]).includes(state)) {
    where.push('m.pipeline_state = ?');
    args.push(state);
  }
  const kp = Number(url.searchParams.get('kp'));
  if (Number.isInteger(kp) && kp > 0) {
    where.push('EXISTS (SELECT 1 FROM mistake_kps mk WHERE mk.mistake_id = m.id AND mk.kp_id = ?)');
    args.push(kp);
  }
  const q = url.searchParams.get('q')?.trim();
  if (q) {
    where.push('(m.source LIKE ? OR m.stem LIKE ? OR m.error_note LIKE ?)');
    const like = `%${q.replace(/[%_]/g, '')}%`;
    args.push(like, like, like);
  }

  // B23: 筛选在分页前执行，返回稳定排序的分页切片与匹配总数
  const pageRaw = Number(url.searchParams.get('page'));
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limitRaw = Number(url.searchParams.get('limit'));
  const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(200, limitRaw) : 50;
  const offset = (page - 1) * limit;

  const whereSql = where.join(' AND ');
  const [countRow, listRes] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM mistakes m WHERE ${whereSql}`)
      .bind(...args)
      .first<{ total: number }>(),
    env.DB.prepare(
      `SELECT m.* FROM mistakes m WHERE ${whereSql} ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?`,
    )
      .bind(...args, limit, offset)
      .all<MistakeRow>(),
  ]);

  const total = Number(countRow?.total ?? 0);
  const items = await loadMistakes(env, user.id, listRes.results);
  return json({
    items,
    total,
    page,
    limit,
    has_more: offset + items.length < total,
  });
};

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const parsed = parseMistake((await readJson<Record<string, unknown>>(request)) ?? {});
  const res = await env.DB.prepare(
    `INSERT INTO mistakes (user_id, source, stem, my_answer, correct_answer, error_causes, error_note, correction, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      user.id,
      parsed.source,
      parsed.stem,
      parsed.my_answer,
      parsed.correct_answer,
      JSON.stringify(parsed.error_causes),
      parsed.error_note,
      parsed.correction,
      parsed.status,
    )
    .run();
  const id = Number(res.meta.last_row_id);
  await setKnowledgePoints(env, id, parsed.kp_ids);
  await ensureLearningOnMistake(env, user.id, id, parsed.kp_ids, parsed.source);
  await bumpPendingL1AndMaybeConsolidate(env, user.id);
  const autoMatch = parsed.stem ? await matchMistakeToAssignments(env, user.id, parsed.stem, id) : { matched: false };
  return json({ item: await findOwnMistake(env, user.id, id), assignment_match: autoMatch }, 201);
};
