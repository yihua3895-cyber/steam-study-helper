import { error, json, readJson, requireUser, str, type Handler } from '../../../../../server/lib';
import {
  buildLearnerContext,
  getVariantState,
  parseVariantRubric,
  recordIdeaCheckAttemptAndUpdateMastery,
  type PracticeVariantRow,
} from '../../../../../server/archive';
import { callLlmJson, resolveLlmConfig, type ChatMessage } from '../../../../../server/deepseek';
import { formatTextbookPrompt } from '../../../../../server/textbook';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

interface IdeaJudgeResult {
  verdict: 'pass' | 'partial' | 'stuck';
  reply: string;
  covered_points?: string[];
  missing_points?: string[];
}

function heuristicMockJudge(
  userText: string,
  rubric: { key_ideas: string[]; boundary_checks: string[]; reference_solution: string },
): IdeaJudgeResult {
  const clean = userText.trim();
  if (/不会|没思路|不知道|忘|放弃|看答案/.test(clean) || clean.length < 4) {
    return {
      verdict: 'stuck',
      reply: `没关系！先别急着算完整道题，提示你一个切入点：${rubric.key_ideas[0] || '先观察题设限制条件与核心等价转化'}。顺着这个方向，你能说说第一步打算怎么做吗？`,
      covered_points: [],
      missing_points: rubric.key_ideas.slice(0, 2),
    };
  }
  if (clean.length >= 10) {
    return {
      verdict: 'pass',
      reply: `思路抓住重点了！（离线模拟演示：未配置模型 API Key，本次仅演示互动流程，不计入正式掌握度）`,
      covered_points: rubric.key_ideas,
      missing_points: [],
    };
  }
  return {
    verdict: 'partial',
    reply: `大方向对了！不过还要补一个最容易丢分的边界检查：${rubric.boundary_checks[0] || '端点开闭或隐含定义域限制'}，你补充一句就可以直接过关啦。`,
    covered_points: rubric.key_ideas.slice(0, 1),
    missing_points: rubric.boundary_checks.slice(0, 1),
  };
}

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!Number.isInteger(id) || id <= 0) return error('变式题 id 不正确');

  const variant = await env.DB.prepare(
    'SELECT * FROM practice_variants WHERE id = ? AND (user_id IS NULL OR user_id = ?)',
  )
    .bind(id, user.id)
    .first<PracticeVariantRow>();
  if (!variant) return error('没有找到这道变式题', 404);

  const body = (await readJson<{ message?: unknown; action?: unknown; used_hints?: unknown }>(request)) ?? {};
  const action = typeof body.action === 'string' ? body.action : 'chat';
  const rubric = parseVariantRubric(variant.rubric_json, variant.steps_json);
  const existingState = await getVariantState(env, user.id, variant.id);
  const roundStartId = existingState?.active_round_start_turn_id ?? 0;

  // B08/B13: 重置当前展示对话，但不删除历史作答或看解答/受引导证据
  if (action === 'reset') {
    const latestTurn = await env.DB.prepare(
      'SELECT COALESCE(MAX(id), 0) AS max_id FROM practice_dialog_turns WHERE user_id = ? AND variant_id = ?',
    )
      .bind(user.id, variant.id)
      .first<{ max_id: number }>();
    const nextStartId = Math.max(roundStartId, Number(latestTurn?.max_id ?? 0));

    await env.DB.prepare(
      `INSERT INTO practice_variant_states
        (user_id, variant_id, session_status, active_round_start_turn_id,
         has_seen_solution, has_received_guide, has_completed_attempt, last_attempt_id, last_outcome_json, updated_at)
       VALUES (?, ?, 'active', ?, 0, 0, 0, NULL, '{}', datetime('now'))
       ON CONFLICT(user_id, variant_id) DO UPDATE SET
         session_status = 'active',
         active_round_start_turn_id = excluded.active_round_start_turn_id,
         updated_at = datetime('now')`,
    )
      .bind(user.id, variant.id, nextStartId)
      .run();
    return json({ ok: true, session_status: 'active' });
  }

  // B13/B08: 主动查看参考思路与解析 -> 显式写入 session_status = 'gave_up' 与持久化看答案证据
  if (action === 'give_up') {
    const isMockMode = !resolveLlmConfig(env).apiKey;
    const reply = `没关系，看清卡点一样有收获！这道题的核心思路是：${rubric.reference_solution || rubric.key_ideas.join('；')}。建议记下关键边界后，隔天换一道新变式再讲一遍思路。`;
    const masteryResult = await recordIdeaCheckAttemptAndUpdateMastery(env, user.id, variant, {
      passed: false,
      usedGuide: true,
      userSummary: '查看参考思路与解析',
      isMock: isMockMode,
    });
    await env.DB.prepare(
      `INSERT INTO practice_dialog_turns (user_id, variant_id, attempt_id, role, content, verdict)
       VALUES (?, ?, ?, 'assistant', ?, 'stuck')`,
    )
      .bind(user.id, variant.id, masteryResult.attempt_id, reply)
      .run();

    const outcomePayload = {
      verdict: 'gave_up' as const,
      reply,
      covered_points: [] as string[],
      missing_points: [...rubric.key_ideas, ...rubric.boundary_checks],
      reference_solution: rubric.reference_solution,
      mastery: masteryResult.mastery,
      finished: true,
      is_mock: isMockMode,
    };

    await env.DB.prepare(
      `INSERT INTO practice_variant_states
        (user_id, variant_id, session_status, active_round_start_turn_id,
         has_seen_solution, has_received_guide, has_completed_attempt, last_attempt_id, last_outcome_json, updated_at)
       VALUES (?, ?, 'gave_up', ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, variant_id) DO UPDATE SET
         session_status = 'gave_up',
         has_seen_solution = MAX(has_seen_solution, excluded.has_seen_solution),
         has_received_guide = MAX(has_received_guide, excluded.has_received_guide),
         has_completed_attempt = MAX(has_completed_attempt, excluded.has_completed_attempt),
         last_attempt_id = excluded.last_attempt_id,
         last_outcome_json = excluded.last_outcome_json,
         updated_at = datetime('now')`,
    )
      .bind(
        user.id,
        variant.id,
        roundStartId,
        isMockMode ? 0 : 1,
        isMockMode ? 0 : 1,
        isMockMode ? 0 : 1,
        masteryResult.attempt_id,
        JSON.stringify(outcomePayload),
      )
      .run();

    return json({
      ...outcomePayload,
      explain_page: masteryResult.explain_page,
    });
  }

  const userMessage = str(body.message, 2000).trim();
  if (!userMessage) return error('请先说说你的解题思路');

  // B14: 读取当前轮次最近 20 条消息后再恢复正序，并独立查询整轮是否受过引导（不依赖截断窗口）
  const [recentHistoryRes, priorGuideRow, kp, learnerContext] = await Promise.all([
    env.DB.prepare(
      `SELECT id, role, content, verdict FROM practice_dialog_turns
       WHERE user_id = ? AND variant_id = ? AND id > ?
       ORDER BY id DESC LIMIT 20`,
    )
      .bind(user.id, variant.id, roundStartId)
      .all<{ id: number; role: 'user' | 'assistant'; content: string; verdict: string }>(),
    env.DB.prepare(
      `SELECT 1 AS hit FROM practice_dialog_turns
       WHERE user_id = ? AND variant_id = ? AND id > ? AND role = 'assistant' AND verdict IN ('partial', 'stuck')
       LIMIT 1`,
    )
      .bind(user.id, variant.id, roundStartId)
      .first<{ hit: number }>(),
    env.DB.prepare('SELECT id, book, chapter, section_code, section_name, name FROM knowledge_points WHERE id = ?')
      .bind(variant.kp_id)
      .first<{
        id: number;
        book: string;
        chapter: string;
        section_code: string;
        section_name: string;
        name: string;
      }>(),
    buildLearnerContext(env, user.id, [variant.kp_id]),
  ]);

  const priorTurns = [...recentHistoryRes.results].reverse();
  const hadPriorGuide = Boolean(priorGuideRow?.hit) || Boolean(body.used_hints);

  // 保存学生本轮发言
  await env.DB.prepare(
    `INSERT INTO practice_dialog_turns (user_id, variant_id, role, content) VALUES (?, ?, 'user', ?)`,
  )
    .bind(user.id, variant.id, userMessage)
    .run();

  const l2Hints = learnerContext.memory_facts
    .slice(0, 4)
    .map((f) => `- [${f.confidence === 'pinned' ? '重点提醒' : f.confidence === 'recurring' ? '高频盲区' : '待观察'}] ${f.statement}`)
    .join('\n');

  const systemPrompt = [
    '你是温和、敏锐、严格遵守沪教版高中数学教材的“讲思路”辅导老师。',
    '核心理念：为学生减负！学生**不需要**把整道题算完，只要用大白话或简短式子讲清「核心转化思路 + 关键易错边界」，你就应该果断判定 verdict="pass"！',
    '严格判定标准：',
    '1. verdict = "pass"：学生已准确说出核心方法，并且提到了关键易错边界（如空集、分母不为0、真数>0、取等条件、开口方向、反函数定义域等），即使没有算出最终数值或表达略口语化，也直接判 pass！并在 reply 中简短表扬 + 帮他顺手补齐收尾结论。',
    '2. verdict = "partial"：学生主思路对了，但漏掉了某个必查边界或关键条件。reply 先肯定对的部分，再只提 **1 句**苏格拉底式引导追问（绝不要直接说出漏掉的具体答案），引导他补一句就过关。',
    '3. verdict = "stuck"：学生完全没思路、方向明显错偏、或回复“不会”。reply 给 **1 句**最小切入点启发（不要直接剧透答案）。',
    '严禁超纲（沪教版高一上严禁使用求导），公式用 $...$ 表示 LaTeX，禁用 Markdown 加粗 **。',
    '只输出一个 JSON 对象：{"verdict":"pass"|"partial"|"stuck","reply":"你的简短回复(≤160字)","covered_points":["学生已讲到的点"],"missing_points":["尚缺的边界或点"]}',
  ].join('\n');

  const contextBlock = [
    `目标知识点：${kp ? `${kp.book} ${kp.section_code} ${kp.section_name} · ${kp.name}` : `KP #${variant.kp_id}`}`,
    `变式题干：${variant.stem}`,
    `核心思路检验清单（供你内部评判，切勿直接原文照抄给学生）：`,
    `- 关键转化：${rubric.key_ideas.join('；') || '抓住核心等价转化'}`,
    `- 易错边界：${rubric.boundary_checks.join('；') || '注意定义域与端点'}`,
    `- 参考完整收尾：${rubric.reference_solution || '略'}`,
    formatTextbookPrompt(learnerContext.textbook_entries),
    l2Hints ? `该学生历史易错习惯（请重点核查他有没有再犯）：\n${l2Hints}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const transcriptText =
    priorTurns.length > 0
      ? priorTurns
          .map((t) => `${t.role === 'user' ? '学生' : 'AI 考官'}：${t.content}`)
          .join('\n')
      : '';

  const messages: ChatMessage[] = [
    { role: 'system', content: `${systemPrompt}\n\n【题目与评分依据】\n${contextBlock}` },
    {
      role: 'user',
      content: [
        transcriptText ? `【此前对话记录】\n${transcriptText}` : '',
        `【学生本轮最新思路】\n${userMessage}`,
        '请严格按要求只输出一个合法 JSON 对象（LaTeX 反斜杠请正确双写转义，例如 \\\\in）。',
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];

  let judged: IdeaJudgeResult | null = null;
  let isMock = false;
  try {
    judged = await callLlmJson<IdeaJudgeResult>(env, {
      messages,
      temperature: 0.2,
      maxTokens: 700,
    });
  } catch (err) {
    return error(err instanceof Error ? err.message : 'AI 评估思路失败', 502);
  }

  if (!judged) {
    isMock = true;
    judged = heuristicMockJudge(userMessage, rubric);
  }

  const verdict: 'pass' | 'partial' | 'stuck' =
    judged.verdict === 'pass' || judged.verdict === 'partial' || judged.verdict === 'stuck'
      ? judged.verdict
      : 'partial';
  const reply = String(judged.reply || '思路收到，能再补充一下关键边界条件吗？')
    .replace(/\*\*/g, '')
    .trim();
  const coveredPoints = Array.isArray(judged.covered_points) ? judged.covered_points.map(String) : [];
  const missingPoints = Array.isArray(judged.missing_points) ? judged.missing_points.map(String) : [];

  let masteryResult: Awaited<ReturnType<typeof recordIdeaCheckAttemptAndUpdateMastery>> | null = null;
  if (verdict === 'pass') {
    masteryResult = await recordIdeaCheckAttemptAndUpdateMastery(env, user.id, variant, {
      passed: true,
      usedGuide: hadPriorGuide,
      userSummary: userMessage,
      isMock,
    });
  }

  await env.DB.prepare(
    `INSERT INTO practice_dialog_turns (user_id, variant_id, attempt_id, role, content, verdict)
     VALUES (?, ?, ?, 'assistant', ?, ?)`,
  )
    .bind(user.id, variant.id, masteryResult?.attempt_id ?? null, reply, verdict)
    .run();

  const outcomePayload =
    verdict === 'pass'
      ? {
          verdict: 'pass' as const,
          reply,
          covered_points: coveredPoints,
          missing_points: missingPoints,
          finished: true,
          is_mock: isMock,
          reference_solution: rubric.reference_solution,
          mastery: masteryResult?.mastery ?? null,
        }
      : null;

  if (verdict === 'pass') {
    await env.DB.prepare(
      `INSERT INTO practice_variant_states
        (user_id, variant_id, session_status, active_round_start_turn_id,
         has_seen_solution, has_received_guide, has_completed_attempt, last_attempt_id, last_outcome_json, updated_at)
       VALUES (?, ?, 'passed', ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, variant_id) DO UPDATE SET
         session_status = 'passed',
         has_seen_solution = MAX(has_seen_solution, excluded.has_seen_solution),
         has_received_guide = MAX(has_received_guide, excluded.has_received_guide),
         has_completed_attempt = MAX(has_completed_attempt, excluded.has_completed_attempt),
         last_attempt_id = excluded.last_attempt_id,
         last_outcome_json = excluded.last_outcome_json,
         updated_at = datetime('now')`,
    )
      .bind(
        user.id,
        variant.id,
        roundStartId,
        isMock ? 0 : 1,
        !isMock && hadPriorGuide ? 1 : 0,
        isMock ? 0 : 1,
        masteryResult?.attempt_id ?? null,
        JSON.stringify(outcomePayload),
      )
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO practice_variant_states
        (user_id, variant_id, session_status, active_round_start_turn_id,
         has_seen_solution, has_received_guide, has_completed_attempt, updated_at)
       VALUES (?, ?, 'active', ?, 0, ?, 0, datetime('now'))
       ON CONFLICT(user_id, variant_id) DO UPDATE SET
         session_status = 'active',
         has_received_guide = MAX(has_received_guide, excluded.has_received_guide),
         updated_at = datetime('now')`,
    )
      .bind(user.id, variant.id, roundStartId, isMock ? 0 : 1)
      .run();
  }

  return json({
    verdict,
    reply,
    covered_points: coveredPoints,
    missing_points: missingPoints,
    finished: verdict === 'pass',
    is_mock: isMock,
    ...(verdict === 'pass'
      ? {
          reference_solution: rubric.reference_solution,
          mastery: masteryResult?.mastery ?? null,
          explain_page: masteryResult?.explain_page ?? null,
        }
      : {}),
  });
};
