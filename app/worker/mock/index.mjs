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
