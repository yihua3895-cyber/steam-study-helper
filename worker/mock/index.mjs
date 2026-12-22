import { mockExplain } from '../stages/explain.mjs';
import { validateExplainPage } from '../stages/validate.mjs';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function mockTranscribe(ctx) {
  const { job, transport } = ctx;
  const mistake = job.mistake;

  await transport.reportProgress(job.id, { stage: 'preprocess', progress: 10 });
  await sleep(220);
  await transport.reportProgress(job.id, {
    stage: 'preprocess',
    progress: 25,
    log: { stage: 'preprocess', ok: true, ms: 220, attempts: 1, mock: true },
  });

  await transport.reportProgress(job.id, { stage: 'transcribe', progress: 40 });
  await sleep(260);
  await transport.reportProgress(job.id, {
    stage: 'transcribe',
    progress: 90,
    log: { stage: 'transcribe', ok: true, ms: 260, attempts: 1, mock: true },
  });

  const draft = {
    source: mistake.source || `模拟试卷 · 错题 #${mistake.id}`,
    stem: mistake.stem?.trim() || '解分式不等式 $\\dfrac{x - 3}{x + 1} \\le 0$。',
    my_answer: mistake.my_answer || '',
    printed_answer: '',
    kp_ids: [],
    uncertain: ['本地模拟识别：未配置 GEMINI_API_KEY，当前未调用真实视觉模型，请核对题干后继续。'],
    is_multi_question: false,
  };

  return { result: JSON.stringify(draft) };
}

export async function mockSolve(ctx) {
  const { job, transport } = ctx;
  const mistake = job.mistake;

  await transport.reportProgress(job.id, { stage: 'solve', progress: 20 });
  await sleep(240);
  await transport.reportProgress(job.id, {
    stage: 'solve',
    progress: 50,
    log: { stage: 'solve', ok: true, ms: 240, attempts: 1, mock: true },
  });

  await transport.reportProgress(job.id, { stage: 'explain', progress: 60 });
  await sleep(240);
  const page = JSON.parse(mockExplain(mistake));
  await transport.reportProgress(job.id, {
    stage: 'explain',
    progress: 80,
    log: { stage: 'explain', ok: true, ms: 240, attempts: 1, mock: true },
  });

  await transport.reportProgress(job.id, { stage: 'validate', progress: 85 });
  await sleep(160);
  const { issues } = validateExplainPage(page);
  await transport.reportProgress(job.id, {
    stage: 'validate',
    progress: 95,
    log: { stage: 'validate', ok: issues.length === 0, ms: 160, attempts: 1, mock: true },
  });

  const correction = page.steps.map((s, i) => `${i + 1}. ${s.t}：${s.d}`).join('\n');

  return {
    result: JSON.stringify(page),
    outputs: {
      final_answer: page.ans,
      correction,
      kp_ids: mistake.knowledge_points?.length ? [] : [14],
      suggested_error_causes: mistake.error_causes?.length ? [] : ['审题错误'],
      meta: {
        checks: [
          {
            claim: '本地模拟验算',
            result: '未配置 GEMINI_API_KEY，使用本地模拟流程验证链路',
            ok: true,
          },
        ],
        confidence: 'high',
        warnings: issues,
      },
    },
  };
}

export async function mockSegment(ctx) {
  const { job, transport } = ctx;
  const pages = Array.isArray(job.pages) ? job.pages : [];
  if (pages.length === 0) throw new Error('该试卷批次没有可切分的页面');

  const splitSubquestions =
    job.paper?.split_subquestions === undefined ? true : Boolean(job.paper.split_subquestions);

  let totalCandidates = 0;
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const progress = Math.max(10, Math.round(((i + 0.5) / pages.length) * 90));
    const stage = `segment_page_${page.page_no}`;
    await transport.reportProgress(job.id, { stage, progress });

    const { buffer } = await transport.getPaperPage(job.id, page.id);
    await sleep(200);

    const mockItems = splitSubquestions
      ? [
          {
            label: `第 ${i * 3 + 1} 题`,
            parent_label: '',
            sub_label: '',
            preview_stem: '求集合 $A \\cap B$ 的取值范围',
            bbox: [40, 40, 320, 960],
            suspected_wrong: true,
            wrong_evidence: '本地模拟：检测到红叉批改痕迹',
            continues_next: false,
            groupParent: false,
          },
          {
            label: `第 ${i * 3 + 2} 题(1)`,
            parent_label: `第 ${i * 3 + 2} 题`,
            sub_label: '(1)',
            preview_stem: '若不等式解集为 $(\\frac{1}{2}, 1)$，求实数 $a$ 的值',
            bbox: [420, 40, 640, 960],
            suspected_wrong: false,
            wrong_evidence: '',
            continues_next: false,
            groupParent: true,
            uploadParent: true,
          },
          {
            label: `第 ${i * 3 + 2} 题(2)`,
            parent_label: `第 ${i * 3 + 2} 题`,
            sub_label: '(2)',
            preview_stem: '若不等式在 $[0, 2]$ 恒成立，求 $a$ 的取值范围',
            bbox: [660, 40, 940, 960],
            suspected_wrong: true,
            wrong_evidence: '本地模拟：第 (2) 小问检测到扣分标记',
            continues_next: false,
            groupParent: true,
            uploadParent: false,
          },
        ]
      : [
          {
            label: `第 ${i * 2 + 1} 题`,
            parent_label: '',
            sub_label: '',
            preview_stem: '求集合 $A \\cap B$ 的取值范围',
            bbox: [40, 40, 360, 960],
            suspected_wrong: true,
            wrong_evidence: '本地模拟：检测到红叉批改痕迹',
            continues_next: false,
            groupParent: false,
          },
          {
            label: `第 ${i * 2 + 2} 题`,
            parent_label: '',
            sub_label: '',
            preview_stem: '含参二次不等式综合解答题（含两小问）',
            bbox: [390, 40, 940, 960],
            suspected_wrong: true,
            wrong_evidence: '本地模拟：检测到扣分标记',
            continues_next: false,
            groupParent: false,
          },
        ];

    let sharedParentKey;
    for (const item of mockItems) {
      const { groupParent, uploadParent, ...metaFields } = item;
      const uploaded = await transport.uploadCandidate(job.id, {
        buffer,
        parentBuffer: groupParent && uploadParent ? buffer : undefined,
        meta: {
          page_id: page.id,
          ...metaFields,
          ...(groupParent && !uploadParent && sharedParentKey ? { parent_crop_r2_key: sharedParentKey } : {}),
        },
      });
      if (groupParent && uploadParent && uploaded?.candidate?.parent_crop_r2_key) {
        sharedParentKey = uploaded.candidate.parent_crop_r2_key;
      }
      totalCandidates++;
    }

    await transport.reportProgress(job.id, {
      stage,
      progress: Math.round(((i + 1) / pages.length) * 95),
      log: { stage, ok: true, count: mockItems.length, mock: true },
    });
  }

  return {
    result: JSON.stringify({ candidate_count: totalCandidates }),
    outputs: {
      title: job.paper?.title || `模拟拍照录题 #${job.paper_id}`,
    },
  };
}

function buildMockVariantTemplate(kp, tier) {
  const topicText = `${kp.chapter || ''} ${kp.name || ''}`;

  if (topicText.includes('反函数')) {
    const stem = '【模拟 AI 专属变式】求函数 $f(x) = \\sqrt{x - 2} + 1\\ (x \\ge 2)$ 的反函数 $f^{-1}(x)$，请口述求解步骤与定义域确定方式。';
    const ans = '$f^{-1}(x) = (x - 1)^2 + 2\\ (x \\ge 1)$';
    return {
      title: `${kp.chapter} · 反函数思路变式`,
      stem,
      steps: [],
      rubric: {
        key_ideas: ['先求原函数值域作为反函数定义域', '由 y = √(x-2) + 1 反解出 x 关于 y 的表达式，再互换 x 与 y'],
        boundary_checks: ['必须写明反函数的定义域为原函数的值域，不能漏写定义域'],
        quick_chips: ['先求原函数值域', '反解 x 并互换 x 与 y', '写明反函数定义域'],
        reference_solution: '原函数值域为 $[1, +\\infty)$；由 $y - 1 = \\sqrt{x - 2}$ 得 $x = (y - 1)^2 + 2$，互换得 $f^{-1}(x) = (x - 1)^2 + 2\\ (x \\ge 1)$。',
      },
      hints: [
        { level: 1, title: '启发', content: '求反函数按三步走：先看原函数值域，再反解并互换变量，最后写明定义域。' },
      ],
      explain_page: {
        version: 1,
        title: `${kp.chapter} · 反函数与定义域（模拟讲解）`,
        type: 'solve',
        topic: `${kp.chapter} · ${kp.name}`,
        summary: '求反函数三步走：先定值域，再反解互换，最后标出反函数定义域。',
        stem,
        ans,
        steps: [
          { t: '先求原函数值域', d: '因为 $x \\ge 2$，所以 $\\sqrt{x - 2} \\ge 0$，得原函数值域为 $y \\ge 1$。', cap: '原函数值域 y ≥ 1 将成为反函数的定义域', dur: 4.5 },
          { t: '反解自变量并互换 x, y', d: '由 $y - 1 = \\sqrt{x - 2}$ 两边平方得 $x = (y - 1)^2 + 2$，互换得 $y = (x - 1)^2 + 2$。', cap: '反解出 x 并互换 x、y 得到反函数解析式', dur: 4.5 },
          { t: '补全反函数定义域', d: '结合第一步值域，完整写出 $f^{-1}(x) = (x - 1)^2 + 2\\ (x \\ge 1)$。', cap: '务必写明反函数定义域 x ≥ 1', dur: 4.5 },
        ],
        visual: {
          kind: 'function',
          xr: [0, 8],
          yr: [0, 8],
          xl: 'x',
          yl: 'y',
          curves: [
            { expr: 'sqrt(x - 2) + 1', label: '原函数 f(x)', seg: 0 },
            { expr: 'x', label: '对称轴 y = x', seg: 1 },
            { expr: '(x - 1)^2 + 2', label: '反函数 f⁻¹(x)', accent: true, seg: 2 },
          ],
          points: [
            { x: 2, y: 1, label: '起点 (2, 1)', seg: 0 },
            { x: 1, y: 2, label: '反函数起点 (1, 2)', accent: true, seg: 2 },
          ],
          note: { text: '本地模拟短片 · 原函数与反函数关于 y = x 对称', seg: 2 },
        },
        isMock: true,
      },
    };
  }

  if (topicText.includes('对数') || topicText.includes('指数')) {
    const stem = '【模拟 AI 专属变式】计算 $\\log_2 5 \\cdot \\log_5 16$ 的值，说说你打算怎么消去中间底数。';
    const ans = '$4$';
    return {
      title: `${kp.chapter} · 对数换底思路变式`,
      stem,
      steps: [],
      rubric: {
        key_ideas: ['用换底公式统一为同底对数，分子分母消去中间项'],
        boundary_checks: ['化简为单一对数后根据幂次关系算出最终值'],
        quick_chips: ['换底公式统一成同底对数', '分子分母交叉约去中间项', '化简为单一对数求值'],
        reference_solution: '$\\dfrac{\\lg 5}{\\lg 2}\\cdot\\dfrac{\\lg 16}{\\lg 5} = \\log_2 16 = 4$。',
      },
      hints: [
        { level: 1, title: '启发', content: '观察相邻两项的真数与底数，利用换底公式把底数统一成 10。' },
      ],
      explain_page: {
        version: 1,
        title: `${kp.chapter} · 换底公式连乘化简（模拟讲解）`,
        type: 'solve',
        topic: `${kp.chapter} · ${kp.name}`,
        summary: '不同底数对数连乘时，统一换底为常用对数即可前后约分。',
        stem,
        ans,
        steps: [
          { t: '统一使用换底公式', d: '将两项均化为常用对数商：$\\dfrac{\\lg 5}{\\lg 2} \\cdot \\dfrac{\\lg 16}{\\lg 5}$。', cap: '利用换底公式统一为常用对数', dur: 4.5 },
          { t: '交叉约分并求值', d: '约去 $\\lg 5$ 得 $\\dfrac{\\lg 16}{\\lg 2} = \\log_2 16 = 4$。', cap: '约去中间项化简求得结果 4', dur: 4.5 },
        ],
        visual: null,
        isMock: true,
      },
    };
  }

  if (topicText.includes('集合')) {
    const stem = '【模拟 AI 专属变式】已知集合 $A = \\{x \\mid m \\le x \\le 2m + 1\\}$，$B = \\{x \\mid -1 \\le x \\le 5\\}$，若 $A \\subseteq B$，请口述分类讨论思路。';
    const ans = '$(-\\infty, -1) \\cup [-1, 2]$ 即 $(-\\infty, 2]$';
    return {
      title: `${kp.chapter} · 含参子集分类变式`,
      stem,
      steps: [],
      rubric: {
        key_ideas: ['遇到含参子集必须分 A = ∅ 与 A ≠ ∅ 两类讨论', '非空时要求两端点均落在 [-1, 5] 内'],
        boundary_checks: ['闭区间空集条件为左端点严格大于右端点，两类结果最后取并集'],
        quick_chips: ['分空集与非空两类讨论', '写闭区间空集端点条件', '两类取并集并核对端点'],
        reference_solution: '① $A = \\varnothing$ 时 $m > 2m + 1 \\Rightarrow m < -1$；② $A \\neq \\varnothing$ 时 $-1 \\le m \\le 2m + 1 \\le 5 \\Rightarrow -1 \\le m \\le 2$；合并得 $m \\le 2$。',
      },
      hints: [
        { level: 1, title: '启发', content: '含参集合子集问题第一步一定要先判断 A 是否可能为空集。' },
      ],
      explain_page: {
        version: 1,
        title: `${kp.chapter} · 含参子集分类讨论（模拟讲解）`,
        type: 'solve',
        topic: `${kp.chapter} · ${kp.name}`,
        summary: '含参子集铁律：先讨论空集，再讨论非空，两类结果取并集。',
        stem,
        ans,
        steps: [
          { t: '先讨论空集情形', d: '当 $A = \\varnothing$ 时，需 $m > 2m + 1$，解得 $m < -1$。', cap: '空集情形：m < -1', dur: 4.5 },
          { t: '再讨论非空情形', d: '当 $A \\neq \\varnothing$ 时，需 $-1 \\le m \\le 2m + 1 \\le 5$，解得 $-1 \\le m \\le 2$。', cap: '非空情形：-1 ≤ m ≤ 2', dur: 4.5 },
          { t: '两类取并集合并', d: '将 $m < -1$ 与 $-1 \\le m \\le 2$ 合并，得最终范围 $(-\\infty, 2]$。', cap: '两类取并集得 (-∞, 2]', dur: 4.5 },
        ],
        visual: {
          kind: 'numberline',
          range: [-4, 5],
          ticks: [-3, -2, -1, 0, 1, 2, 3, 4],
          intervals: [
            { from: null, to: -1, left: 'inf', right: 'open', row: -50, label: '空集分支 m < -1', seg: 0 },
            { from: -1, to: 2, left: 'closed', right: 'closed', row: -100, label: '非空分支 [-1, 2]', seg: 1 },
            { from: null, to: 2, left: 'inf', right: 'closed', row: -150, label: '并集 (-∞, 2]', accent: true, seg: 2 },
          ],
          note: { text: '本地模拟短片 · 空集与非空分支取并集', seg: 2 },
        },
        isMock: true,
      },
    };
  }

  // 默认：分式不等式（题干、答案、数轴可视化完全来自同一套样例）
  const stem = '【模拟 AI 专属变式】解分式不等式 $\\dfrac{x - 5}{x + 1} \\le 0$，请口述你的等价转化与边界检查思路。';
  const ans = '$(-1, 5]$';
  return {
    title: `${kp.chapter} · ${tier === 'deep' ? '深度思路变式' : '基础思路变式'}`,
    stem,
    steps: [],
    rubric: {
      key_ideas: ['不能直接去分母，等价转化为 (x-5)(x+1) ≤ 0 且分母不为 0'],
      boundary_checks: ['明确分母零点必须空心，分子零点可取实心'],
      quick_chips: ['商转积做等价变形', '单独列出分母不为 0', '核对分子实心与分母空心'],
      reference_solution: '等价于 $(x-5)(x+1) \\le 0$ 且 $x \\neq -1$，解集为 $(-1, 5]$。',
    },
    hints: [
      { level: 1, title: '启发', content: '未知分母正负时严禁直接去分母，想想如何商转积并保留分母限制。' },
    ],
    explain_page: {
      version: 1,
      title: `${kp.chapter} · 分式不等式边界核验（模拟讲解）`,
      type: 'solve',
      topic: `${kp.chapter} · ${kp.name}`,
      summary: '分式不等式商转积后，分母零点永远画空心。',
      stem,
      ans,
      steps: [
        { t: '等价转化为整式乘积', d: '将 $\\dfrac{x - 5}{x + 1} \\le 0$ 等价转化为 $(x - 5)(x + 1) \\le 0$ 且 $x + 1 \\neq 0$。', cap: '商转积并同步写出分母 x + 1 ≠ 0', dur: 4.5 },
        { t: '解整式不等式并标端点', d: '由 $(x - 5)(x + 1) \\le 0$ 得 $[-1, 5]$，再把分母零点 $x = -1$ 挖空。', cap: '排除分母零点 x = -1，得到 (-1, 5]', dur: 4.5 },
      ],
      visual: {
        kind: 'numberline',
        range: [-3, 7],
        ticks: [-2, -1, 0, 1, 2, 3, 4, 5, 6],
        intervals: [
          { from: -1, to: 5, left: 'closed', right: 'closed', row: -50, label: '整式积解集 [-1, 5]', seg: 0 },
          { from: -1, to: 5, left: 'open', right: 'closed', row: -102, label: '挖去 x = -1 → (-1, 5]', accent: true, seg: 1 },
        ],
        note: { text: '本地模拟短片 · 分母零点永远画空心', seg: 1 },
      },
      isMock: true,
    },
  };
}

export async function mockGenerateVariant(ctx) {
  const { job, transport } = ctx;
  const kp = job.knowledge_point || { id: job.kp_id || 14, chapter: '一元二次不等式', name: '分式不等式与边界核验' };
  const tier = job.variant_request?.tier === 'deep' ? 'deep' : 'basic';
  const variantKind = job.variant_request?.variant_kind === 'followup' ? 'followup' : 'immediate';

  await transport.reportProgress(job.id, { stage: 'generate_variant', progress: 45 });
  await sleep(120);

  const tpl = buildMockVariantTemplate(kp, tier);
  const payload = {
    kp_id: kp.id,
    tier,
    variant_kind: variantKind,
    title: tpl.title,
    stem: tpl.stem,
    steps: tpl.steps,
    rubric: tpl.rubric,
    hints: tpl.hints,
    ...(tier === 'deep' ? { explain_page: tpl.explain_page } : {}),
  };

  await transport.reportProgress(job.id, {
    stage: 'generate_variant',
    progress: 95,
    log: { stage: 'generate_variant', ok: true, tier, mock: true },
  });

  return { result: JSON.stringify(payload) };
}

export async function mockExplainVariant(ctx) {
  const { job, transport } = ctx;
  const variant = job.variant;
  const kp = job.knowledge_point || { chapter: '高中数学', name: variant?.title || '变式讲解' };
  await transport.reportProgress(job.id, { stage: 'explain_variant', progress: 50 });
  await sleep(120);

  const rubric = variant?.rubric || {};
  const ideas = Array.isArray(rubric.key_ideas) && rubric.key_ideas.length > 0 ? rubric.key_ideas : ['识别题目结构与核心转化条件'];
  const checks = Array.isArray(rubric.boundary_checks) ? rubric.boundary_checks : [];
  const refSol = rubric.reference_solution || '请结合核心思路完成收尾核验。';

  const steps = [
    ...ideas.map((idea, idx) => ({
      t: `第 ${idx + 1} 步：核心转化思路`,
      d: idea,
      cap: idea.slice(0, 50),
      dur: 4.5,
    })),
    ...(checks.length > 0
      ? [
          {
            t: '边界与易错核验',
            d: checks.join('；'),
            cap: checks[0].slice(0, 50),
            dur: 4.5,
          },
        ]
      : []),
    {
      t: '完整收尾结论',
      d: refSol,
      cap: '核对完整解答与最终结论',
      dur: 4.5,
    },
  ];

  const page = {
    version: 1,
    title: `${variant?.title || '变式互动讲解'}（本地模拟）`,
    type: 'solve',
    topic: `${kp.chapter} · ${kp.name}`,
    summary: '基于本题核心思路清单生成的本地模拟分步讲解（配置模型 API Key 后可生成个性化 2D 动画）。',
    stem: variant?.stem || '',
    ans: refSol,
    steps,
    visual: null,
    isMock: true,
  };

  return { result: JSON.stringify(page) };
}

export async function mockConsolidateMemory(ctx) {
  const { job, transport } = ctx;
  await transport.reportProgress(job.id, { stage: 'consolidate_memory', progress: 50 });
  await sleep(200);
  const existing = job.current_synthesis || {};
  return {
    result: JSON.stringify({
      operations: [],
      synthesis: {
        summary_text:
          existing.summary_text ||
          '已完成本地模拟学习画像整理：建议做题时优先列出定义域、空集与端点开闭等前置边界条件，再展开计算。',
        focus_points: existing.focus_points?.length ? existing.focus_points : ['先写限制条件与边界再推导'],
        recent_wins: existing.recent_wins?.length ? existing.recent_wins : ['保持每日变式讲思路练习节奏'],
      },
    }),
  };
}
