import { ERROR_CAUSES, error, json, readJson, requireUser, STATUSES, str, type Handler } from '../../../../server/lib';
import { findOwnMistake, setKnowledgePoints } from '../../../../server/mistakes';
import { ensureLearningOnMistake } from '../../../../server/archive';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);
const NOT_FOUND = '没有找到这道错题';

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const item = await findOwnMistake(env, user.id, idOf(params.id));
  return item ? json({ item }) : error(NOT_FOUND, 404);
};

export const onRequestPut: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  const existing = await findOwnMistake(env, user.id, id);
  if (!existing) return error(NOT_FOUND, 404);
  const body = (await readJson<Record<string, unknown>>(request)) ?? {};

  const sets: string[] = [];
  const args: (string | number)[] = [];

  if ('status' in body) {
    if (!(STATUSES as readonly string[]).includes(body.status as string)) return error('状态不正确');
    sets.push('status = ?');
    args.push(body.status as string);
  }
  if ('stem' in body) {
    const nextStem = str(body.stem, 5000).trim();
    sets.push('stem = ?');
    args.push(nextStem);

    if (nextStem !== existing.stem.trim()) {
      const nextStemVersion = (existing.stem_version ?? 1) + 1;
      const meta = { ...(existing.ai_meta as Record<string, unknown>) };
      const prevHistory = Array.isArray(meta.stale_history) ? [...meta.stale_history] : [];
      if (existing.correct_answer || existing.correction || meta.solve) {
        prevHistory.push({
          stem_version: existing.stem_version ?? 1,
          stem: existing.stem,
          correct_answer: existing.correct_answer,
          correction: existing.correction,
          solve: meta.solve ?? null,
          invalidated_at: new Date().toISOString(),
        });
      }
      delete meta.solve;
      meta.stale = {
        reason: 'stem_changed',
        previous_stem_version: existing.stem_version ?? 1,
        invalidated_at: new Date().toISOString(),
      };
      if (prevHistory.length > 0) {
        meta.stale_history = prevHistory.slice(-5);
      }

      sets.push('stem_version = ?');
      args.push(nextStemVersion);
      sets.push('correct_answer = ?');
      args.push('');
      sets.push('correction = ?');
      args.push('');
      sets.push('pipeline_state = ?');
      args.push(nextStem ? 'needs_review' : 'manual');
      sets.push('ai_meta = ?');
      args.push(JSON.stringify(meta));
    }
  }
  if ('error_causes' in body) {
    const causes = Array.isArray(body.error_causes)
      ? [...new Set(body.error_causes.filter((c): c is string => (ERROR_CAUSES as readonly string[]).includes(c as string)))]
      : [];
    sets.push('error_causes = ?');
    args.push(JSON.stringify(causes));
  }
  if ('error_note' in body) {
    sets.push('error_note = ?');
    args.push(str(body.error_note, 1000).trim());
  }

  if (sets.length > 0) {
    sets.push("updated_at = datetime('now')");
    await env.DB.prepare(`UPDATE mistakes SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`)
      .bind(...args, id, user.id)
      .run();
  }

  if ('kp_ids' in body && Array.isArray(body.kp_ids)) {
    const kpIds = [...new Set(body.kp_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
    await setKnowledgePoints(env, id, kpIds);
    await ensureLearningOnMistake(env, user.id, id, kpIds, existing.source);
  }

  return json({ item: await findOwnMistake(env, user.id, id) });
};

export const onRequestDelete: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  const existing = await findOwnMistake(env, user.id, id);
  if (!existing) return error(NOT_FOUND, 404);
  const { results } = await env.DB.prepare('SELECT r2_key FROM mistake_images WHERE mistake_id = ? AND user_id = ?')
    .bind(id, user.id)
    .all<{ r2_key: string }>();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ai_jobs WHERE mistake_id = ? AND user_id = ?').bind(id, user.id),
    env.DB.prepare('DELETE FROM mistake_images WHERE mistake_id = ?').bind(id),
    env.DB.prepare('DELETE FROM mistake_kps WHERE mistake_id = ?').bind(id),
    env.DB.prepare('DELETE FROM mistakes WHERE id = ? AND user_id = ?').bind(id, user.id),
  ]);
  if (results.length) {
    await env.FILES.delete(results.map((r) => r.r2_key)).catch((e) => console.error('R2 delete failed:', e));
  }
  return json({ ok: true });
};
