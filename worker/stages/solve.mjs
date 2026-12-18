import { chatCompletion, chatJson } from '../llm/gemini.mjs';
import { ValidationError } from '../pipeline/run-stage.mjs';
import { checkLatex } from '../tools/latex.mjs';
import { executeTool, MATH_TOOLS } from '../tools/math.mjs';

const MAX_TOOL_ROUNDS = 6;

const SOLVE_SCHEMA = {
  type: 'json_schema',
  json_schema: {
    name: 'solve_mistake',
    schema: {
      type: 'object',
      properties: {
        final_answer: { type: 'string' },
        steps: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              detail: { type: 'string' },
            },
            required: ['title', 'detail'],
            additionalProperties: false,
          },
        },
        checks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              claim: { type: 'string' },
              result: { type: 'string' },
              ok: { type: 'boolean' },
            },
            required: ['claim', 'result', 'ok'],
            additionalProperties: false,
          },
        },
        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        kp_ids: {
          type: 'array',
          items: { type: 'integer' },
        },
        suggested_error_causes: {
          type: 'array',
          items: { type: 'string', enum: ['概念不清', '审题错误', '方法不会', '计算错误', '粗心'] },
        },
      },
      required: ['final_answer', 'steps', 'checks', 'confidence'],
      additionalProperties: false,
    },
  },
};

const COMPARE_SCHEMA = {
  type: 'json_schema',
  json_schema: {
    name: 'compare_answers',
    schema: {
      type: 'object',
      properties: {
        same: { type: 'boolean' },
        note: { type: 'string' },
      },
      required: ['same', 'note'],
      additionalProperties: false,
    },
  },
};

const stripBold = (s) => (typeof s === 'string' ? s.replace(/\*\*/g, '').trim() : '');

function normalizeAnswerForCompare(s) {
  return String(s || '')
    .replace(/\\dfrac/g, '\\frac')
    .replace(/\\tfrac/g, '\\frac')
    .replace(/[\s$,，。；;]+/g, '')
    .toLowerCase();
}

export async function runSolve(ctx, { mistake, knowledgePoints = [], previousIssues }) {
  const kpListText =
    Array.isArray(knowledgePoints) && knowledgePoints.length > 0
      ? `可选知识点列表（格式 id: 章节 · 名称）：\n${knowledgePoints.map((k) => `${k.id}: ${k.chapter} · ${k.name}`).join('\n')}`
      : '';
  const userLines = [
    `题干：${mistake.stem}`,
    mistake.source ? `题目来源：${mistake.source}` : '',
    mistake.my_answer ? `学生原答案：${mistake.my_answer}` : '',
    mistake.error_causes?.length ? `错因：${mistake.error_causes.join('、')}` : '',
    mistake.error_note ? `卡点说明：${mistake.error_note}` : '',
    kpListText,
  ].filter(Boolean);

  if (previousIssues && previousIssues.length > 0) {
    userLines.push(`上一次解答未通过格式或公式校验，请修正：\n- ${previousIssues.join('\n- ')}`);
  }

  const messages = [
    {
      role: 'system',
      content: [
        '你是严谨的高中数学解题与验算专家。',
        '请独立分析题目，检查定义域、分母不为 0、根号非负、分类讨论和退化情形。',
        '在得出最终结论前，务必调用提供的数学计算工具（evaluate / check_roots / sample_function / check_domain）验证关键根、端点、交点和边界值。',
        '工具参数必须使用 mathjs 语法（如 x^2, sqrt(x), (k+1)/x），不要使用 LaTeX。',
        '解答正文中的公式使用 $...$ 表示 LaTeX，严禁使用 Markdown 加粗符号 **。',
      ].join('\n'),
    },
    { role: 'user', content: userLines.join('\n') },
  ];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await chatCompletion({
      temperature: 0.1,
      maxTokens: 4096,
      tools: MATH_TOOLS,
      messages,
    });
    ctx.recordUsage(res.usage);

    if (res.toolCalls.length === 0) {
      if (res.content) {
        messages.push({ role: 'assistant', content: res.content });
      }
      break;
    }

    messages.push({
      role: 'assistant',
      content: res.content || '',
      tool_calls: res.toolCalls,
    });

    for (const tc of res.toolCalls) {
      const fnName = tc?.function?.name || '';
      const fnArgs = tc?.function?.arguments || '{}';
      const output = executeTool(fnName, fnArgs);
      messages.push({
        role: 'tool',
        tool_call_id: tc.id || fnName,
        content: JSON.stringify(output),
      });
    }
  }

  messages.push({
    role: 'user',
    content:
      '请把你刚才验算后的完整解答整理成规定 JSON 对象输出：包含 final_answer（公式用 $...$）、steps（每步 { title, detail }，不要用 **）、checks（验算记录数组 { claim, result, ok }）、confidence（high/medium/low），以及从可选知识点列表中匹配出的 1~2 个 kp_ids，和根据学生原答案/卡点推断的 1~2 个 suggested_error_causes（可选值：概念不清/审题错误/方法不会/计算错误/粗心）。',
  });

  const { data, usage } = await chatJson({
    temperature: 0.1,
    maxTokens: 4096,
    responseFormat: SOLVE_SCHEMA,
    messages,
  });
  ctx.recordUsage(usage);

  const finalAnswer = stripBold(data?.final_answer);
  const steps = Array.isArray(data?.steps)
    ? data.steps
        .filter((s) => s && typeof s.title === 'string' && typeof s.detail === 'string')
        .map((s) => ({ title: stripBold(s.title), detail: stripBold(s.detail) }))
        .filter((s) => s.title && s.detail)
    : [];
  const checks = Array.isArray(data?.checks)
    ? data.checks
        .filter((c) => c && typeof c.claim === 'string')
        .slice(0, 12)
        .map((c) => ({
          claim: stripBold(c.claim).slice(0, 200),
          result: stripBold(String(c.result ?? '')).slice(0, 200),
          ok: Boolean(c.ok),
        }))
    : [];
  const confidence =
    data?.confidence === 'high' || data?.confidence === 'medium' || data?.confidence === 'low'
      ? data.confidence
      : 'medium';

  const issues = [];
  if (!finalAnswer) issues.push('未生成最终答案');
  if (steps.length === 0) issues.push('未生成解答步骤');
  issues.push(...checkLatex(finalAnswer, '最终答案'));
  steps.forEach((s, idx) => {
    issues.push(...checkLatex(s.detail, `解答第 ${idx + 1} 步`));
  });
  if (issues.length > 0) throw new ValidationError(issues);

  const correction = steps.map((s, i) => `${i + 1}. ${s.title}：${s.detail}`).join('\n');

  let answerConflict = null;
  const printed = typeof mistake.ai_meta?.transcribe?.printed_answer === 'string'
    ? mistake.ai_meta.transcribe.printed_answer.trim()
    : '';
  if (printed && normalizeAnswerForCompare(printed) !== normalizeAnswerForCompare(finalAnswer)) {
    try {
      const cmp = await chatJson({
        temperature: 0,
        maxTokens: 512,
        responseFormat: COMPARE_SCHEMA,
        messages: [
          {
            role: 'system',
            content:
              '判断两份高中数学答案在数学上是否等价。只输出 JSON：{ "same": boolean, "note": "简短说明差异（≤80字）" }。',
          },
          {
            role: 'user',
            content: `题干：${mistake.stem}\n卷面参考答案：${printed}\nAgent 验算结果：${finalAnswer}`,
          },
        ],
      });
      ctx.recordUsage(cmp.usage);
      if (!cmp.data?.same) {
        answerConflict = {
          printed,
          agent: finalAnswer,
          note: stripBold(cmp.data?.note || '卷面答案与验算结果存在差异，请人工复核').slice(0, 200),
        };
      }
    } catch {
      answerConflict = {
        printed,
        agent: finalAnswer,
        note: '卷面答案与验算结果写法不一致，请对照核对。',
      };
    }
  }

  const validKpIdSet = new Set(knowledgePoints.map((k) => k.id));
  const kpIds = Array.isArray(data?.kp_ids)
    ? [...new Set(data.kp_ids.map(Number).filter((n) => validKpIdSet.has(n)))].slice(0, 3)
    : [];
  const allowedCauses = new Set(['概念不清', '审题错误', '方法不会', '计算错误', '粗心']);
  const suggestedErrorCauses = Array.isArray(data?.suggested_error_causes)
    ? [...new Set(data.suggested_error_causes.filter((c) => allowedCauses.has(c)))].slice(0, 2)
    : [];

  return {
    final_answer: finalAnswer,
    steps,
    correction,
    checks,
    confidence,
    answer_conflict: answerConflict,
    kp_ids: kpIds,
    suggested_error_causes: suggestedErrorCauses,
  };
}
