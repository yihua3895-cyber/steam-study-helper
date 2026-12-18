import { chatJson } from '../llm/gemini.mjs';
import { checkLatex } from '../tools/latex.mjs';
import { runExplain } from './explain.mjs';
import { validateExplainPage } from './validate.mjs';

const stripBold = (s) => (typeof s === 'string' ? s.replace(/\*\*/g, '').trim() : '');

const SOUL_PROTOCOLS = {
  foundation: [
    '【教学协议：基础慢讲】',
    '- 强制先补齐相关概念定义与前置公式（严格依据沪教版教材表述）；',
    '- 推导步幅拆细为 4–5 步，每一步都讲清楚“为什么要这么转化”；',
    '- 在关键易错处顺手举 1 个小反例帮学生避坑。',
  ].join('\n'),
  guided: [
    '【教学协议：引导启发】',
    '- 优先对照学生原错解或易错习惯点破卡点；',
    '- 每一步先抛出切入思路再展开关键推导，把边界核验作为独立一步突出强调。',
  ].join('\n'),
  concise: [
    '【教学协议：精炼提速】',
    '- 压缩为 2–3 步核心等价转化，去除冗长铺垫；',
    '- 结尾直接给出考场避坑口诀与边界核验清单。',
  ].join('\n'),
};

export function formatLearnerProfilePrompt(learnerContext) {
  if (!learnerContext || typeof learnerContext !== 'object') return '';
  const styleKey = learnerContext.preferences?.explain_style || 'guided';
  const parts = [SOUL_PROTOCOLS[styleKey] || SOUL_PROTOCOLS.guided];

  // 沪教版教材权威依据与禁超纲范围约束
  if (Array.isArray(learnerContext.textbook_entries) && learnerContext.textbook_entries.length > 0) {
    const tbLines = ['【沪教版教材依据与范围约束（严禁超纲，高一上禁用导数）】'];
    for (const e of learnerContext.textbook_entries.slice(0, 4)) {
      tbLines.push(`- [${e.book} ${e.section_code} ${e.section_name}] ${e.title}：${e.content}`);
      if (e.scope_guard) tbLines.push(`  ※ 范围约束：${e.scope_guard}`);
    }
    parts.push(tbLines.join('\n'));
  } else {
    parts.push('【教学范围约束】严格遵循沪教版《普通高中教科书·数学 必修第一册》（2020 版），高一上尚未学习导数，严禁使用求导法。');
  }

  // L3 综合画像 + L2 结构化易错习惯卡片
  const l3 = learnerContext.memory_synthesis?.summary_text;
  if (l3) {
    parts.push(`【L3 个人学习画像】\n${l3}`);
  }
  if (Array.isArray(learnerContext.memory_facts) && learnerContext.memory_facts.length > 0) {
    const l2Lines = ['【L2 个人易错习惯与盲区（重点避坑与定向核查）】'];
    for (const f of learnerContext.memory_facts.slice(0, 6)) {
      const badge = f.confidence === 'pinned' ? '重点置顶' : f.confidence === 'recurring' ? '高频盲区' : '待观察';
      l2Lines.push(`- [${badge}] ${f.statement}`);
    }
    parts.push(l2Lines.join('\n'));
  } else {
    // 兼容无 L2 时回退到粗错因统计
    if (Array.isArray(learnerContext.top_error_causes) && learnerContext.top_error_causes.length > 0) {
      parts.push(
        `【历史高频错因】${learnerContext.top_error_causes.map((c) => `${c.cause}(${c.count}次)`).join('、')}`,
      );
    }
    if (Array.isArray(learnerContext.recent_error_notes) && learnerContext.recent_error_notes.length > 0) {
      parts.push(`【近期自述卡点】${learnerContext.recent_error_notes.slice(0, 3).join('；')}`);
    }
  }

  return parts.join('\n\n');
}

async function validateVariantDraft(ctx, draft, knowledgePoint) {
  const issues = [];
  if (!draft?.stem || draft.stem.length < 8) issues.push('题干过短或为空');
  issues.push(...checkLatex(draft?.stem || '', '变式题干'));
  const rubric = draft?.rubric || {};
  if (!Array.isArray(rubric.key_ideas) || rubric.key_ideas.length === 0) {
    issues.push('缺少核心思路得分点 key_ideas');
  }
  if (!rubric.reference_solution) {
    issues.push('缺少参考收尾解答 reference_solution');
  }
  issues.push(...checkLatex(rubric.reference_solution || '', '参考收尾解答'));

  if (issues.length > 0) return issues;

  // 独立低温度数学校验 Judge：核查题意完备性、解答正确性与沪教版不超纲
  const { data, usage } = await chatJson({
    temperature: 0,
    maxTokens: 512,
    responseFormat: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: [
          '你是严谨的上海高中数学审题专家。请独立校验下面这道变式题与参考解答：',
          '检查项：1) 题设条件是否完备无矛盾；2) 参考结论与核心思路在数学上是否完全正确；3) 是否遵守沪教版高一上范围（未使用导数等超纲方法）；4) 关键边界（空集、分母不为0、真数>0、定义域、取等条件）是否齐全。',
          '只输出 JSON：{"ok": boolean, "issues": ["问题1", ...]}。若完全正确则 issues 为空数组。',
        ].join('\n'),
      },
      {
        role: 'user',
        content: [
          `目标知识点：${knowledgePoint.chapter} · ${knowledgePoint.name}`,
          `题干：${draft.stem}`,
          `核心思路：${(rubric.key_ideas || []).join('；')}`,
          `易错边界：${(rubric.boundary_checks || []).join('；')}`,
          `参考解答：${rubric.reference_solution}`,
        ].join('\n'),
      },
    ],
  });
  ctx.recordUsage(usage);

  if (data && data.ok === false && Array.isArray(data.issues) && data.issues.length > 0) {
    return data.issues.map(stripBold).filter(Boolean).slice(0, 5);
  }
  return [];
}

export async function runGenerateVariant(ctx, { knowledgePoint, mistake, learnerContext, variantRequest }) {
  const tier = variantRequest?.tier === 'deep' ? 'deep' : 'basic';
  const variantKind = variantRequest?.variant_kind === 'followup' ? 'followup' : 'immediate';

  const baseUserParts = [
    `目标知识点：${knowledgePoint.chapter} · ${knowledgePoint.name}`,
    `题目深度：${tier === 'deep' ? '深度思考变式（多一步边界核验或含参分类讨论，适合配互动视频讲解）' : '基础巩固变式（单一核心转化，轻快练思路）'}`,
    `变式类型：${variantKind === 'followup' ? '隔日变式（更换条件、表示形式或反向设问，检验迁移能力）' : '即时变式（保留核心方法，更换数值与情境）'}`,
    mistake?.stem ? `参考原错题题干：${mistake.stem}` : '',
    mistake?.error_note ? `学生在原题的卡点：${mistake.error_note}` : '',
    formatLearnerProfilePrompt(learnerContext),
  ].filter(Boolean);

  let previousIssues = [];
  let accepted = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const userContent = [
      ...baseUserParts,
      previousIssues.length > 0 ? `上一次命制未通过独立审题校验，请修正以下问题后重新出题：\n- ${previousIssues.join('\n- ')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const { data, usage } = await chatJson({
      temperature: attempt === 0 ? 0.35 : 0.15,
      maxTokens: 2048,
      responseFormat: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: [
            '你是上海高中数学教研员，请围绕指定沪教版知识点与学生个人学习档案，命制一道用于「口述思路对话检验」的高质量变式题（无需出选择题，重点考查核心思路与易错边界）。',
            '严格要求：',
            '1. 题设条件完备、无歧义，严格符合沪教版高一上范围（严禁需要用导数）；公式用 $...$ 表示 LaTeX，禁用 ** 加粗。',
            '2. rubric.key_ideas 列出 2~3 条核心转化思路；rubric.boundary_checks 列出 1~2 条必查边界（特别针对该学生 L2 易错习惯）；rubric.quick_chips 给 3~4 个不超过 14 字的思维快捷提示短语（不能直接泄露最终数值答案）；rubric.reference_solution 给出简明完整的参考解答。',
            '只输出一个 JSON 对象：',
            '{ "title": "简洁标题(≤24字)", "stem": "完整题干", "rubric": { "key_ideas": ["..."], "boundary_checks": ["..."], "quick_chips": ["..."], "reference_solution": "..." }, "hints": [{ "level": 1, "title": "启发", "content": "..." }] }',
          ].join('\n'),
        },
        { role: 'user', content: userContent },
      ],
    });
    ctx.recordUsage(usage);

    const draft = {
      kp_id: knowledgePoint.id,
      tier,
      variant_kind: variantKind,
      title: stripBold(data?.title || `${knowledgePoint.chapter}思路变式`),
      stem: stripBold(data?.stem || ''),
      steps: [],
      rubric: {
        key_ideas: Array.isArray(data?.rubric?.key_ideas) ? data.rubric.key_ideas.map(stripBold).filter(Boolean).slice(0, 4) : [],
        boundary_checks: Array.isArray(data?.rubric?.boundary_checks)
          ? data.rubric.boundary_checks.map(stripBold).filter(Boolean).slice(0, 4)
          : [],
        quick_chips: Array.isArray(data?.rubric?.quick_chips)
          ? data.rubric.quick_chips.map(stripBold).filter(Boolean).slice(0, 4)
          : ['先看定义域与限制条件', '写出核心等价转化', '检查边界与等号'],
        reference_solution: stripBold(data?.rubric?.reference_solution || ''),
      },
      hints: Array.isArray(data?.hints)
        ? data.hints.slice(0, 3).map((h, idx) => ({
            level: idx + 1,
            title: stripBold(h?.title || ['启发', '下一步', '局部推导'][idx]),
            content: stripBold(h?.content || ''),
          }))
        : [],
    };

    const issues = await validateVariantDraft(ctx, draft, knowledgePoint);
    if (issues.length === 0) {
      accepted = draft;
      break;
    }
    previousIssues = issues;
  }

  if (!accepted) {
    throw new Error(`生成的变式题未通过自动数学校验：${previousIssues.join('；')}`);
  }

  let explainPage = null;
  if (tier === 'deep') {
    try {
      explainPage = await runExplainVariant(ctx, {
        variant: {
          id: 0,
          title: accepted.title,
          stem: accepted.stem,
          steps: [],
          rubric: accepted.rubric,
        },
        knowledgePoint,
        learnerContext,
      });
    } catch {
      explainPage = null;
    }
  }

  return {
    ...accepted,
    ...(explainPage ? { explain_page: explainPage } : {}),
  };
}

export async function runExplainVariant(ctx, { variant, knowledgePoint, learnerContext }) {
  const rubric = variant.rubric || {};
  const finalStep = Array.isArray(variant.steps) && variant.steps.length > 0 ? variant.steps[variant.steps.length - 1] : null;
  const finalAnswer = rubric.reference_solution || finalStep?.options?.[finalStep.correct_index] || '';
  const correction =
    rubric.key_ideas?.length > 0
      ? [...rubric.key_ideas, ...(rubric.boundary_checks || []), rubric.reference_solution]
          .filter(Boolean)
          .map((line, i) => `${i + 1}. ${line}`)
          .join('\n')
      : (variant.steps || [])
          .map((s, i) => `${i + 1}. ${s.label}：${s.options?.[s.correct_index] || ''}。${s.explanation || ''}`)
          .join('\n');

  const pseudoMistake = {
    id: variant.id || 0,
    source: variant.title || '深度变式互动讲解',
    stem: variant.stem,
    correct_answer: finalAnswer,
    error_causes: (learnerContext?.top_error_causes ?? []).slice(0, 2).map((c) => c.cause),
    error_note: (learnerContext?.recent_error_notes ?? [])[0] || '',
    knowledge_points: knowledgePoint ? [knowledgePoint] : [],
  };

  const page = await runExplain(ctx, {
    mistake: pseudoMistake,
    solveResult: { final_answer: finalAnswer, correction },
    learnerContext,
    previousIssues: [],
  });

  const validation = validateExplainPage(page);
  if (validation.visualIssues.length > 0) {
    return { ...page, visual: null };
  }
  return page;
}
