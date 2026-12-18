import { error, json, readJson, requireUser, type Handler } from '../../../../../server/lib';
import { evaluateAttemptAndUpdateMastery, type PracticeVariantRow } from '../../../../../server/archive';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!Number.isInteger(id) || id <= 0) return error('变式题 id 不正确');

  const row = await env.DB.prepare(
    'SELECT * FROM practice_variants WHERE id = ? AND (user_id IS NULL OR user_id = ?)',
  )
    .bind(id, user.id)
    .first<PracticeVariantRow>();
  if (!row) return error('没有找到这道变式题', 404);

  const body = await readJson<{ selected_indices?: unknown; used_hints?: unknown }>(request);
  if (!Array.isArray(body?.selected_indices) || body.selected_indices.length < 2) {
    return error('请完成每一步的选择后再提交');
  }
  const selected = body.selected_indices.map(Number);
  if (selected.some((n) => !Number.isInteger(n) || n < 0 || n > 10)) {
    return error('存在未选择的步骤');
  }
  const usedHints = Number(body.used_hints ?? 0);

  const evaluation = await evaluateAttemptAndUpdateMastery(env, user.id, row, selected, usedHints);
  return json(evaluation, 201);
};
