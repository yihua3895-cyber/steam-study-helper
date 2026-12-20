import { error, json, readJson, requireUser, type Handler } from '../../../../../server/lib';
import {
  evaluateAttemptAndUpdateMastery,
  parseVariantSteps,
  type PracticeVariantRow,
} from '../../../../../server/archive';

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

  const steps = parseVariantSteps(row.steps_json);
  if (steps.length < 2) {
    return json(
      {
        error: '该变式题为对话讲思路题型，不支持旧版选择题提交接口，请改用讲思路对话接口',
        code: 'DIALOG_VARIANT_ONLY',
        chat_endpoint: `/api/practice/variants/${row.id}/chat`,
      },
      400,
    );
  }

  const body = await readJson<{ selected_indices?: unknown; used_hints?: unknown }>(request);
  if (!Array.isArray(body?.selected_indices) || body.selected_indices.length !== steps.length) {
    return error(`请完成全部 ${steps.length} 个步骤的选择后再提交`);
  }
  const selected = body.selected_indices.map(Number);
  for (let i = 0; i < steps.length; i++) {
    const idx = selected[i];
    const maxOpt = Array.isArray(steps[i].options) ? steps[i].options.length : 0;
    if (!Number.isInteger(idx) || idx < 0 || idx >= maxOpt) {
      return error(`第 ${i + 1} 步的选项索引超出有效范围`);
    }
  }
  const usedHints = Number(body.used_hints ?? 0);

  const evaluation = await evaluateAttemptAndUpdateMastery(env, user.id, row, selected, usedHints);
  return json(evaluation, 201);
};
