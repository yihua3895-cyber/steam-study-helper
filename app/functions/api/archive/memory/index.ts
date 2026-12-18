import { error, json, readJson, requireUser, type Handler } from '../../../../server/lib';
import { createManualMemoryFact, getProfileSynthesis, listMemoryFacts } from '../../../../server/memory';

export const onRequestGet: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const includeAll = new URL(request.url).searchParams.get('all') === '1';
  const [facts, synthesis] = await Promise.all([
    listMemoryFacts(env, user.id, { includeAll }),
    getProfileSynthesis(env, user.id),
  ]);
  return json({ facts, synthesis });
};

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const body = (await readJson<{ statement?: unknown; category?: unknown; kp_id?: unknown }>(request)) ?? {};
  const statement = typeof body.statement === 'string' ? body.statement.trim() : '';
  if (!statement) return error('请填写你要记住的学习习惯或易错提醒');
  const fact = await createManualMemoryFact(env, user.id, {
    statement,
    category: body.category,
    kp_id: body.kp_id,
  });
  return fact ? json({ fact }, 201) : error('创建失败', 500);
};
