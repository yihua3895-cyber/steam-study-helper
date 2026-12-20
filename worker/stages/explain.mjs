import { chatJson } from '../llm/gemini.mjs';
import { formatLearnerProfilePrompt } from './variant.mjs';

const stripBold = (s) => (typeof s === 'string' ? s.replace(/\*\*/g, '').trim() : '');

export function knowledgePointText(mistake) {
  return (mistake?.knowledge_points ?? []).map((item) => `${item.chapter} · ${item.name}`).join('；');
}

export function mockExplain(mistake) {
  const source = mistake?.source || `错题 #${mistake?.id ?? 1}`;
  const topic = knowledgePointText(mistake) || '不等式与函数综合';
  const cause = (mistake?.error_causes ?? []).join('、') || '关键边界条件遗漏';
  const note = mistake?.error_note
    ? `你记录的卡点是「${mistake.error_note}」，下面重点把这一步拆开看。`
    : '先跟着步骤看清条件变化，最后一步再核对答案。';
  const isFunc = /函数|抛物线|二次|单调|最值|导数|图像/.test(`${mistake?.stem || ''}${topic}`);

  if (isFunc) {
    return JSON.stringify({
      version: 1,
      title: source,
      type: 'solve',
      topic,
      summary: `本地模拟讲解（错因：${cause}）。${note}`,
      stem: mistake?.stem || '已知函数 $f(x) = x^2 - 2x - 3$，求 $f(x) \\le 0$ 的解集及最小值。',
      ans: mistake?.correct_answer || '解集为 $[-1, 3]$，当 $x = 1$ 时取得最小值 $-4$。',
      isMock: true,
      steps: [
        {
          t: '画出函数图像看趋势',
          d: '先观察二次项系数 $a = 1 > 0$，抛物线开口向上。先定开口方向和大致位置，再算关键点。',
          cap: '开口向上，先画出抛物线 y = x² − 2x − 3',
          dur: 4.5,
        },
        {
          t: '找对称轴与顶点',
          d: '对称轴为 $x = -\\dfrac{b}{2a} = 1$，代入得顶点 $(1, -4)$，这就是函数的最小值点。',
          cap: '对称轴 x = 1，顶点 (1, −4) 即最低点',
          dur: 4.5,
        },
        {
          t: '求零点并核对端点',
          d: '令 $x^2 - 2x - 3 = (x - 3)(x + 1) = 0$，得零点 $x_1 = -1, x_2 = 3$。题目含等号，端点均为实心。',
          cap: '与 x 轴交于 (−1, 0) 和 (3, 0)，端点均能取到',
          dur: 5,
        },
        {
          t: '结合图像写出结论',
          d: '图像在 $x$ 轴下方（含交点）的部分对应 $x \\in [-1, 3]$；同时别忘了检查定义域是否有限制。',
          cap: 'x 轴下方对应区间 [−1, 3]，最小值在顶点取到',
          dur: 4.5,
        },
      ],
      visual: {
        kind: 'function',
        xr: [-3, 5],
        yr: [-5, 6],
        xl: 'x',
        yl: 'y',
        curves: [{ expr: 'x^2 - 2*x - 3', label: 'y = x² − 2x − 3', accent: true, seg: 0 }],
        vlines: [{ x: 1, label: 'x = 1', seg: 1 }],
        points: [
          { x: 1, y: -4, label: '顶点 (1, −4)', accent: true, seg: 1 },
          { x: -1, y: 0, label: '(−1, 0)', seg: 2 },
          { x: 3, y: 0, label: '(3, 0)', seg: 2 },
        ],
        hlines: [{ y: -4, label: 'ymin = −4', seg: 3 }],
        note: { text: '本地模拟短片 · 配置 GEMINI_API_KEY 后将按真实题干生成', seg: 3 },
      },
    });
  }

  return JSON.stringify({
    version: 1,
    title: source,
    type: 'solve',
    topic,
    summary: `本地模拟讲解（错因：${cause}）。${note}`,
    stem: mistake?.stem || '解分式不等式 $\\dfrac{x - 3}{x + 1} \\le 0$。',
    ans: mistake?.correct_answer || '$(-1, 3]$',
    isMock: true,
    steps: [
      {
        t: '先看定义域，排除分母为 0',
        d: '遇到分式不等式，第一步永远是写出分母不为 $0$：$x + 1 \\neq 0 \\Rightarrow x \\neq -1$。这一步最容易漏。',
        cap: '先在数轴上标出关键点 −1 和 3',
        dur: 4.5,
      },
      {
        t: '等价转化为整式乘积',
        d: '商小于等于 $0$ 等价于分子分母异号或分子为 $0$，即 $(x - 3)(x + 1) \\le 0$ 且 $x \\neq -1$。',
        cap: '转化为 (x − 3)(x + 1) ≤ 0，先看闭区间 [−1, 3]',
        dur: 4.5,
      },
      {
        t: '检验端点开闭',
        d: '$x = 3$ 使分子为 $0$，满足 $\\le 0$，画实心点；$x = -1$ 使分母为 $0$，必须挖空画空心圈。',
        cap: '−1 处分母为 0 必须空心，3 处满足等号为实心',
        dur: 5,
      },
      {
        t: '写出最终解集并复盘',
        d: '把数轴上的有效区间直接读出来即可。订正完隔一天遮住答案重做一遍，确认不会再漏定义域。',
        cap: '最终解集为 (−1, 3]，左开右闭',
        dur: 4.5,
      },
    ],
    visual: {
      kind: 'numberline',
      range: [-3, 5],
      ticks: [-3, -2, -1, 0, 1, 2, 3, 4, 5],
      intervals: [
        { from: -1, to: 3, left: 'closed', right: 'closed', row: -42, label: '(x−3)(x+1) ≤ 0', accent: false, seg: 1 },
        { from: -1, to: 3, left: 'open', right: 'closed', row: -96, label: '排除 x = −1 → (−1, 3]', accent: true, seg: 2 },
      ],
      note: { text: '本地模拟短片 · 配置 GEMINI_API_KEY 后将按真实题干生成', seg: 3 },
    },
  });
}

function sanitizeWorkerVisual(rawVisual) {
  if (!rawVisual || typeof rawVisual !== 'object' || Array.isArray(rawVisual)) return null;
  const isTuple = (a) =>
    Array.isArray(a) && a.length === 2 && Number.isFinite(a[0]) && Number.isFinite(a[1]) && a[0] < a[1];

  if (rawVisual.kind === 'function') {
    if (!isTuple(rawVisual.xr) || !isTuple(rawVisual.yr)) return null;
    if (!Array.isArray(rawVisual.curves) || rawVisual.curves.length === 0) return null;
    return {
      ...rawVisual,
      curves: rawVisual.curves.filter((c) => c && typeof c.expr === 'string' && c.expr.trim()),
      points: Array.isArray(rawVisual.points) ? rawVisual.points : [],
      vlines: Array.isArray(rawVisual.vlines) ? rawVisual.vlines : [],
      hlines: Array.isArray(rawVisual.hlines) ? rawVisual.hlines : [],
    };
  }
  if (rawVisual.kind === 'numberline') {
    if (!isTuple(rawVisual.range)) return null;
    if (!Array.isArray(rawVisual.intervals) || rawVisual.intervals.length === 0) return null;
    return {
      ...rawVisual,
      intervals: rawVisual.intervals.filter((iv) => iv && typeof iv === 'object'),
      ticks: Array.isArray(rawVisual.ticks) ? rawVisual.ticks : undefined,
    };
  }
  return null;
}

export function compactExplainPage(page, maxChars = 48_000) {
  if (JSON.stringify(page).length <= maxChars) return page;
  const copy = {
    ...page,
    title: String(page.title || '').slice(0, 120),
    topic: String(page.topic || '').slice(0, 120),
    summary: String(page.summary || '').slice(0, 600),
    diagnosis: String(page.diagnosis || '').slice(0, 800),
    textbook_ref: String(page.textbook_ref || '').slice(0, 200),
    stem: String(page.stem || '').slice(0, 4000),
    ans: String(page.ans || '').slice(0, 1000),
    steps: Array.isArray(page.steps)
      ? page.steps.map((s) => ({
          ...s,
          t: String(s.t || '').slice(0, 120),
          d: String(s.d || '').slice(0, 3000),
          cap: typeof s.cap === 'string' ? s.cap.slice(0, 80) : undefined,
        }))
      : [],
  };
  if (JSON.stringify(copy).length <= maxChars) return copy;
  return { ...copy, visual: null };
}

export function normalizeExplainPage(raw, mistake, fallbackAnswer = '') {
  const steps = Array.isArray(raw?.steps)
    ? raw.steps
        .filter((s) => s && typeof s.t === 'string' && typeof s.d === 'string')
        .slice(0, 6)
        .map((s) => ({
          t: stripBold(s.t),
          d: stripBold(s.d),
          cap: typeof s.cap === 'string' ? stripBold(s.cap).slice(0, 60) : undefined,
          dur: typeof s.dur === 'number' && s.dur >= 2 && s.dur <= 12 ? s.dur : 5,
        }))
    : [];
  if (steps.length === 0) throw new Error('模型未返回有效的讲解步骤');

  const type = raw.type === 'choice' || raw.type === 'fill' || raw.type === 'solve' ? raw.type : 'solve';
  const visual = sanitizeWorkerVisual(raw.visual);

  return compactExplainPage({
    version: 1,
    title: typeof raw.title === 'string' && raw.title.trim() ? stripBold(raw.title) : mistake.source || `错题 #${mistake.id}`,
    type,
    topic: typeof raw.topic === 'string' ? stripBold(raw.topic) : knowledgePointText(mistake),
    summary: typeof raw.summary === 'string' ? stripBold(raw.summary) : '',
    diagnosis: typeof raw.diagnosis === 'string' ? stripBold(raw.diagnosis) : '',
    textbook_ref: typeof raw.textbook_ref === 'string' ? stripBold(raw.textbook_ref) : '',
    stem: typeof raw.stem === 'string' && raw.stem.trim() ? stripBold(raw.stem) : mistake.stem || '',
    ans: typeof raw.ans === 'string' && raw.ans.trim() ? stripBold(raw.ans) : fallbackAnswer || mistake.correct_answer || '',
    steps,
    visual,
    isMock: false,
  });
}

export async function runExplain(ctx, { mistake, solveResult, learnerContext, previousIssues }) {
  const profilePrompt = formatLearnerProfilePrompt(learnerContext);
  const userLines = [
    `题目来源：${mistake.source || '未填写'}`,
    `题干：${mistake.stem}`,
    mistake.my_answer ? `学生原错解（请做 Dual-Loop 错解先诊）：${mistake.my_answer}` : '',
    `已验算最终答案：${solveResult.final_answer}`,
    `已验算解答步骤：\n${solveResult.correction}`,
    `学生错因：${(mistake.error_causes ?? []).join('、') || '未填写'}`,
    `卡点说明：${mistake.error_note || '未填写'}`,
    `知识点：${knowledgePointText(mistake) || '未填写'}`,
    profilePrompt,
  ].filter(Boolean);

  if (previousIssues && previousIssues.length > 0) {
    userLines.push(`上一次生成的讲解页未通过自动校验，请修正以下问题：\n- ${previousIssues.join('\n- ')}`);
  }

  const { data, usage } = await chatJson({
    temperature: 0.2,
    maxTokens: 4096,
    messages: [
      {
        role: 'system',
        content: [
          '你是严格遵循上海教育出版社《普通高中教科书·数学》（2020 版）的单题互动讲解网页内容生成器（遵循 exam-explainer 标准）。',
          '请严格基于已验算的答案与解答步骤来组织讲解，不要改动最终结论，严禁超纲（高一上禁止求导），不要使用 Markdown 加粗符号 **。',
          '只输出一个 JSON 对象，不要输出任何额外文字。字段如下：',
          '- title: 题目简洁标题（优先使用题目来源或核心考点）',
          '- type: "choice" | "fill" | "solve"',
          '- topic: 考点短语',
          '- textbook_ref: 对应的沪教版教材出处（如 "沪教版《必修第一册》2.2 节"）',
          '- diagnosis: Dual-Loop 错解诊断（若学生提供了原错解或卡点，精准指出他在哪一步走偏、为什么会产生这个错觉，≤90字；若无则留空字符串）',
          '- summary: 一句话点出学生卡点与解题主线（不超过 50 字）',
          '- stem: 整理后的完整题干，公式用 $...$',
          '- ans: 最终答案（公式用 $...$；注意不要在中间步骤提前泄露完整最终答案）',
          '- steps: 2 到 5 个步骤的数组，每项 { t: 动作型短标题, d: 解释与关键式子(支持 $...$，禁用 **), cap: 纯文本字幕(≤30字，用 Unicode 如 ² √ ≤ ≥ ≠ ∅ ∞，不用 TeX), dur: 4.5~6 }；至少有一步专门检验定义域/端点/取等条件',
          '- visual: 仅当题目适合数轴区间或函数图像演示时提供，否则为 null。支持两种格式：',
          '  1) 数轴: { "kind":"numberline", "range":[min,max], "ticks":[...], "intervals":[{"from":数字或null,"to":数字或null,"left":"open|closed|inf","right":"open|closed|inf","row":-42,"label":"区间说明","accent":true/false,"seg":第几步出现(0起)}], "note":{"text":"结论","seg":最后一步索引} }',
          '  2) 函数: { "kind":"function", "xr":[xmin,xmax], "yr":[ymin,ymax], "xl":"x", "yl":"y", "curves":[{"expr":"mathjs语法如 x^2-2*x-3","label":"y=...","accent":true,"seg":0}], "points":[{"x":1,"y":-4,"label":"顶点","open":false,"accent":true,"seg":1}], "vlines":[{"x":1,"label":"x=1","seg":1}], "hlines":[], "note":{"text":"结论","seg":最后一步索引} }',
        ].join('\n'),
      },
      { role: 'user', content: userLines.join('\n\n') },
    ],
  });
  ctx.recordUsage(usage);

  return normalizeExplainPage(data, mistake, solveResult.final_answer);
}
