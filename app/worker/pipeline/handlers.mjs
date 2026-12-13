import { config } from '../config.mjs';
import { mockSegment, mockSolve, mockTranscribe } from '../mock/index.mjs';
import { runExplain } from '../stages/explain.mjs';
import { normalizeImage } from '../stages/preprocess.mjs';
import { runSegmentPage } from '../stages/segment.mjs';
import { runSolve } from '../stages/solve.mjs';
import { runTranscribe } from '../stages/transcribe.mjs';
import { validateExplainPage } from '../stages/validate.mjs';
import { runStage, ValidationError } from './run-stage.mjs';

function createUsageTracker() {
  const total = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  return {
    record(usage) {
      if (!usage || typeof usage !== 'object') return;
      total.prompt_tokens += Number(usage.prompt_tokens || 0);
      total.completion_tokens += Number(usage.completion_tokens || 0);
      total.total_tokens += Number(usage.total_tokens || 0);
    },
    snapshot() {
      return total.total_tokens > 0 ? { ...total } : undefined;
    },
  };
}

export async function handleTranscribe(baseCtx) {
  if (config.IS_MOCK) return mockTranscribe(baseCtx);

  const tracker = createUsageTracker();
  const ctx = { ...baseCtx, recordUsage: tracker.record };
  const imageIds = ctx.job.mistake?.image_ids ?? [];
  if (imageIds.length === 0) throw new Error('这道错题没有关联图片，无法识别');

  const { rawImages, preparedImages } = await runStage(
    ctx,
    { name: 'preprocess', progress: 10, retries: 0 },
    async () => {
      const rawList = [];
      const prepList = [];
      for (const imageId of imageIds) {
        const raw = await ctx.transport.getImage(ctx.job.id, imageId);
        rawList.push(raw);
        prepList.push(await normalizeImage(raw.buffer, 0));
      }
      return { rawImages: rawList, preparedImages: prepList };
    },
  );

  const draft = await runStage(
    ctx,
    { name: 'transcribe', progress: 40, retries: 2 },
    async (stageCtx, { previousIssues }) =>
      runTranscribe(stageCtx, {
        rawImages,
        preparedImages,
        knowledgePoints: ctx.job.knowledge_points ?? [],
        previousIssues,
      }),
  );

  return { result: JSON.stringify(draft) };
}

export async function handleSolve(baseCtx) {
  if (config.IS_MOCK) return mockSolve(baseCtx);

  const mistake = baseCtx.job.mistake;
  if (!mistake?.stem?.trim()) {
    throw new Error('这道题还没有题干，请先识别或填写题干后再解题');
  }

  const tracker = createUsageTracker();
  const ctx = { ...baseCtx, recordUsage: tracker.record };

  const solveResult = await runStage(
    ctx,
    { name: 'solve', progress: 20, retries: 2 },
    async (stageCtx, { previousIssues }) => runSolve(stageCtx, { mistake, previousIssues }),
  );

  let finalPage = null;
  let finalWarnings = [];

  const maxExplainRetries = 2;
  let lastPage = null;
  let lastValidation = { issues: [], textIssues: [], visualIssues: [] };

  try {
    finalPage = await runStage(
      ctx,
      { name: 'explain', progress: 60, retries: maxExplainRetries },
      async (stageCtx, { previousIssues }) => {
        const page = await runExplain(stageCtx, { mistake, solveResult, previousIssues });
        lastPage = page;
        await ctx.transport.reportProgress(ctx.job.id, { stage: 'validate', progress: 85 });
        const validation = validateExplainPage(page);
        lastValidation = validation;
        if (validation.issues.length > 0) {
          throw new ValidationError(validation.issues);
        }
        return page;
      },
    );
  } catch (err) {
    if (err instanceof ValidationError && lastPage) {
      if (lastValidation.textIssues.length === 0 && lastValidation.visualIssues.length > 0) {
        finalPage = { ...lastPage, visual: null };
        finalWarnings = ['图像动画配置未通过自动校验，已自动降级为纯文字分步讲解'];
      } else {
        finalPage = lastPage;
        finalWarnings = lastValidation.issues.slice(0, 6);
      }
    } else {
      throw err;
    }
  }

  const meta = {
    checks: solveResult.checks,
    confidence: solveResult.confidence,
    ...(solveResult.answer_conflict ? { answer_conflict: solveResult.answer_conflict } : {}),
    ...(finalWarnings.length > 0 ? { warnings: finalWarnings } : {}),
    ...(tracker.snapshot() ? { usage: tracker.snapshot() } : {}),
  };

  return {
    result: JSON.stringify(finalPage),
    outputs: {
      final_answer: solveResult.final_answer,
      correction: solveResult.correction,
      meta,
    },
  };
}

export async function handleSegment(baseCtx) {
  if (config.IS_MOCK) return mockSegment(baseCtx);

  const pages = Array.isArray(baseCtx.job.pages) ? baseCtx.job.pages : [];
  if (pages.length === 0) throw new Error('该试卷批次没有可切分的页面');

  const tracker = createUsageTracker();
  const ctx = { ...baseCtx, recordUsage: tracker.record };

  let totalCandidates = 0;
  let inferredTitle = '';

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const progress = Math.max(5, Math.round(((i + 0.5) / pages.length) * 90));
    const stageName = `segment_page_${page.page_no}`;
    const res = await runStage(
      ctx,
      { name: stageName, progress, retries: 1 },
      async (stageCtx) => {
        const { buffer } = await ctx.transport.getPaperPage(ctx.job.id, page.id);
        return runSegmentPage(stageCtx, { rawBuffer: buffer, page });
      },
    );
    totalCandidates += res.count;
    if (!inferredTitle && res.title) inferredTitle = res.title;
  }

  return {
    result: JSON.stringify({ candidate_count: totalCandidates }),
    outputs: {
      title: inferredTitle || undefined,
    },
  };
}

export const HANDLERS = {
  transcribe: handleTranscribe,
  ocr: handleTranscribe,
  solve: handleSolve,
  explain: handleSolve,
  segment: handleSegment,
};
