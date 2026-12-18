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

  let totalCandidates = 0;
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const progress = Math.max(10, Math.round(((i + 0.5) / pages.length) * 90));
    const stage = `segment_page_${page.page_no}`;
    await transport.reportProgress(job.id, { stage, progress });

    const { buffer } = await transport.getPaperPage(job.id, page.id);
    await sleep(200);

    const mockItems = [
      {
        label: `第 ${page.page_no} 页 · 第 ${i * 3 + 1} 题`,
        bbox: [40, 40, 320, 960],
        suspected_wrong: true,
        wrong_evidence: '本地模拟：检测到红叉批改痕迹',
        continues_next: false,
      },
      {
        label: `第 ${page.page_no} 页 · 第 ${i * 3 + 2} 题`,
        bbox: [350, 40, 640, 960],
        suspected_wrong: false,
        wrong_evidence: '',
        continues_next: false,
      },
      {
        label: `第 ${page.page_no} 页 · 第 ${i * 3 + 3} 题`,
        bbox: [670, 40, 960, 960],
        suspected_wrong: true,
        wrong_evidence: '本地模拟：检测到扣分标记',
        continues_next: false,
      },
    ];

    for (const item of mockItems) {
      await transport.uploadCandidate(job.id, {
        buffer,
        meta: { page_id: page.id, ...item },
      });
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
      title: job.paper?.title || `模拟试卷导入 #${job.paper_id}`,
    },
  };
}

export async function mockGenerateVariant(ctx) {
  const { job, transport } = ctx;
  const kp = job.knowledge_point || { id: job.kp_id || 14, chapter: '一元二次不等式', name: '分式不等式与边界核验' };
  const tier = job.variant_request?.tier === 'deep' ? 'deep' : 'basic';
  const variantKind = job.variant_request?.variant_kind === 'followup' ? 'followup' : 'immediate';

  await transport.reportProgress(job.id, { stage: 'generate_variant', progress: 45 });
  await sleep(260);

  const steps =
    tier === 'deep'
      ? [
          {
            role: 'strategy',
            label: '第一步：思路拆解与等价转化',
            prompt: `围绕「${kp.name}」，面对 $\\dfrac{x - 5}{x + 1} \\le 0$，正确的第一步转化是：`,
            options: [
              '转化为 $(x - 5)(x + 1) \\le 0$ 且保留分母不为 $0$（$x \\neq -1$）',
              '直接两边同乘 $x + 1$ 得 $x - 5 \\le 0$',
              '转化为 $(x - 5)(x + 1) \\le 0$ 即可，无需考虑分母',
              '拆成 $x - 5 \\le 0$ 且 $x + 1 \\le 0$',
            ],
            correct_index: 0,
            explanation: '未知 $x+1$ 正负时不能直接去分母，商非正等价于积非正且分母不为 $0$。',
          },
          {
            role: 'key_step',
            label: '第二步：关键核验与边界开闭',
            prompt: '检验临界点 $x = -1$ 与 $x = 5$ 是否能取等号：',
            options: [
              '$x = -1$ 必须空心（分母为 $0$），$x = 5$ 实心（分子可为 $0$）',
              '两端点均实心',
              '两端点均空心',
              '$x = -1$ 实心，$x = 5$ 空心',
            ],
            correct_index: 0,
            explanation: '原不等式含等号，分子零点 $5$ 可取，分母零点 $-1$ 必须排除。',
          },
          {
            role: 'final_answer',
            label: '第三步：写出最终结论',
            prompt: '综合前两步，不等式的解集为：',
            options: ['$(-1, 5]$', '$[-1, 5]$', '$(-1, 5)$', '$(-\\infty, -1) \\cup [5, +\\infty)$'],
            correct_index: 0,
            explanation: '结合数轴与端点开闭，解集为 $(-1, 5]$。',
          },
        ]
      : [
          {
            role: 'key_step',
            label: '第一步：关键思路选择',
            prompt: `针对「${kp.name}」，计算 $\\log_2 5 \\cdot \\log_5 16$ 的核心步骤是：`,
            options: [
              '用换底公式化为 $\\dfrac{\\lg 5}{\\lg 2} \\cdot \\dfrac{\\lg 16}{\\lg 5} = \\log_2 16$',
              '写成 $\\log_2(5 + 16)$',
              '写成 $\\log_{10}(5 \\times 16)$',
              '把真数相减得 $\\log_2(16 - 5)$',
            ],
            correct_index: 0,
            explanation: '相邻项底数与真数相同，换底公式可直接消去中间项 $\\lg 5$。',
          },
          {
            role: 'final_answer',
            label: '第二步：写出最终答案',
            prompt: '化简 $\\log_2 16$ 的结果是：',
            options: ['$4$', '$2$', '$8$', '$3$'],
            correct_index: 0,
            explanation: '$16 = 2^4$，故 $\\log_2 16 = 4$。',
          },
        ];

  const explainPage =
    tier === 'deep'
      ? JSON.parse(
          mockExplain({
            id: job.id,
            source: `${kp.chapter} · AI 个性化深度变式`,
            stem: '解分式不等式 $\\dfrac{x - 5}{x + 1} \\le 0$。',
            correct_answer: '$(-1, 5]$',
            error_causes: (job.learner_context?.top_error_causes ?? []).slice(0, 2).map((c) => c.cause),
            error_note: (job.learner_context?.recent_error_notes ?? [])[0] || '',
            knowledge_points: [kp],
          }),
        )
      : undefined;

  const payload = {
    kp_id: kp.id,
    tier,
    variant_kind: variantKind,
    title: `${kp.chapter} · AI 专属思路变式`,
    stem:
      tier === 'deep'
        ? `【模拟 AI 专属深度变式】解分式不等式 $\\dfrac{x - 5}{x + 1} \\le 0$，请口述你的等价转化与边界检查思路。`
        : `【模拟 AI 专属基础变式】计算 $\\log_2 5 \\cdot \\log_5 16$ 的值，说说你打算怎么消去中间底数。`,
    steps,
    rubric:
      tier === 'deep'
        ? {
            key_ideas: ['不能直接去分母，等价转化为 (x-5)(x+1) ≤ 0 且分母不为 0'],
            boundary_checks: ['明确分母零点 x = -1 必须空心，分子零点 x = 5 可取实心'],
            quick_chips: ['商转积：(x-5)(x+1) ≤ 0', '同步限制分母 x ≠ -1', '分子实心、分母空心'],
            reference_solution: '等价于 $(x-5)(x+1) \\le 0$ 且 $x \\neq -1$，解集为 $(-1, 5]$。',
          }
        : {
            key_ideas: ['用换底公式统一为常用对数 lg，分子分母消去中间项 lg5'],
            boundary_checks: ['化简为 log_2 16 = 4'],
            quick_chips: ['换底公式统一成 lg', '约去中间项 lg5', '化简为 log₂16 = 4'],
            reference_solution: '$\\dfrac{\\lg 5}{\\lg 2}\\cdot\\dfrac{\\lg 16}{\\lg 5} = \\log_2 16 = 4$。',
          },
    hints: [
      { level: 1, title: '启发', content: '先看题目最关键的限制条件或等价转化方向，不要急着直接写结果。' },
      { level: 2, title: '下一步', content: tier === 'deep' ? '商转积并标出分母零点 $x \\neq -1$。' : '利用换底公式把底数统一成 $10$。' },
      { level: 3, title: '局部推导', content: tier === 'deep' ? '$(x-5)(x+1) \\le 0$ 得 $[-1, 5]$，再挖去分母零点 $-1$。' : '约去 $\\lg 5$ 后剩下 $\\log_2 16$。' },
    ],
    ...(explainPage ? { explain_page: explainPage } : {}),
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
  await transport.reportProgress(job.id, { stage: 'explain_variant', progress: 50 });
  await sleep(220);

  const page = JSON.parse(
    mockExplain({
      id: variant?.id || job.id,
      source: variant?.title || '深度变式互动讲解',
      stem: variant?.stem || '',
      correct_answer: '',
      error_causes: (job.learner_context?.top_error_causes ?? []).slice(0, 2).map((c) => c.cause),
      error_note: (job.learner_context?.recent_error_notes ?? [])[0] || '',
      knowledge_points: job.knowledge_point ? [job.knowledge_point] : [],
    }),
  );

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
