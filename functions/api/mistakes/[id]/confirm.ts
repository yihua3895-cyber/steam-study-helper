import { error, json, readJson, requireUser, str, type Handler } from '../../../../server/lib';
import { createJob, jobView } from '../../../../server/jobs';
import { findOwnMistake } from '../../../../server/mistakes';
import { matchMistakeToAssignments } from '../../../../server/teacher';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  const existing = await findOwnMistake(env, user.id, id);
  if (!existing) return error('没有找到这道错题', 404);

  const body = await readJson<{ stem?: unknown }>(request);
  const stem = str(body?.stem, 5000).trim();
  if (!stem) return error('请先核对并填写题干');

  const stemChanged = stem !== existing.stem.trim();
  const nextStemVersion = stemChanged ? (existing.stem_version ?? 1) + 1 : (existing.stem_version ?? 1);

  if (stemChanged) {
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
    delete meta.stale;
    if (prevHistory.length > 0) meta.stale_history = prevHistory.slice(-5);

    await env.DB.prepare(
      `UPDATE mistakes
       SET stem = ?, stem_version = ?, correct_answer = '', correction = '', pipeline_state = 'solving',
           ai_meta = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    )
      .bind(stem, nextStemVersion, JSON.stringify(meta), id, user.id)
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE mistakes SET stem = ?, pipeline_state = 'solving', updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    )
      .bind(stem, id, user.id)
      .run();
  }

  const created = await createJob(env, user.id, id, 'solve', nextStemVersion);
  if (!created) return error('创建解题任务失败', 500);

  const autoMatch = await matchMistakeToAssignments(env, user.id, stem, id);
  return json({
    item: await findOwnMistake(env, user.id, id),
    job: jobView(created.job),
    assignment_match: autoMatch,
  });
};
