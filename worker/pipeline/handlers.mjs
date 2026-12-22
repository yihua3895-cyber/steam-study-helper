import { getConfig } from '../config.mjs';
import {
  mockConsolidateMemory,
  mockExplainVariant,
  mockGenerateVariant,
  mockSegment,
  mockSolve,
  mockTranscribe,
} from '../mock/index.mjs';
import { runExplain } from '../stages/explain.mjs';
import { runConsolidateMemory } from '../stages/memory.mjs';
import { normalizeImage } from '../stages/preprocess.mjs';
import { runSegmentPage } from '../stages/segment.mjs';
import { runSolve } from '../stages/solve.mjs';
import { runTranscribe } from '../stages/transcribe.mjs';
import { validateExplainPage } from '../stages/validate.mjs';
import { runExplainVariant, runGenerateVariant } from '../stages/variant.mjs';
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
  const cfg = getConfig();
  if (cfg.IS_VISION_MOCK) return mockTranscribe(baseCtx);
  if (!cfg.HAS_VISION_MODEL) {
    throw new Error(
      '当前仅配置了文本模型，缺少视觉模型通道。请在项目根目录 .dev.vars 中配置 VISION_API_KEY / VISION_BASE_URL / VISION_MODEL（或 GEMINI_API_KEY）后再拍照识题，或直接手动录入题干。',
    );
  }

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
  const cfg = getConfig();
  if (cfg.IS_TEXT_MOCK) return mockSolve(baseCtx);

  const mistake = baseCtx.job.mistake;
  if (!mistake?.stem?.trim()) {
    throw new Error('这道题还没有题干，请先识别或填写题干后再解题');
  }

  const tracker = createUsageTracker();
  const ctx = { ...baseCtx, recordUsage: tracker.record };

  const solveResult = await runStage(
    ctx,
    { name: 'solve', progress: 20, retries: 2 },
    async (stageCtx, { previousIssues }) =>
      runSolve(stageCtx, {
        mistake,
        knowledgePoints: ctx.job.knowledge_points ?? [],
        previousIssues,
      }),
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
        const page = await runExplain(stageCtx, {
          mistake,
          solveResult,
          learnerContext: ctx.job.learner_context,
          previousIssues,
        });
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

  const mergedWarnings = [...(solveResult.warnings ?? []), ...finalWarnings];
  const meta = {
    checks: solveResult.checks,
    confidence: solveResult.confidence,
    verified_by_tools: Boolean(solveResult.verified_by_tools),
    verification_status: solveResult.verification_status ?? 'unverified',
    tool_checks_count: Number(solveResult.tool_checks_count ?? 0),
    ...(solveResult.answer_conflict ? { answer_conflict: solveResult.answer_conflict } : {}),
    ...(mergedWarnings.length > 0 ? { warnings: mergedWarnings } : {}),
    ...(tracker.snapshot() ? { usage: tracker.snapshot() } : {}),
  };

  return {
    result: JSON.stringify(finalPage),
    outputs: {
      final_answer: solveResult.final_answer,
      correction: solveResult.correction,
      kp_ids: solveResult.kp_ids,
      suggested_error_causes: solveResult.suggested_error_causes,
      meta,
    },
  };
}

export async function handleSegment(baseCtx) {
  const cfg = getConfig();
  if (cfg.IS_VISION_MOCK) return mockSegment(baseCtx);
  if (!cfg.HAS_VISION_MODEL) {
    throw new Error(
      '当前仅配置了文本模型，缺少视觉模型通道。请在项目根目录 .dev.vars 中配置 VISION_API_KEY / VISION_BASE_URL / VISION_MODEL（或 GEMINI_API_KEY）后再进行整卷切题。',
    );
  }

  const pages = Array.isArray(baseCtx.job.pages) ? baseCtx.job.pages : [];
  if (pages.length === 0) throw new Error('该试卷批次没有可切分的页面');

  const tracker = createUsageTracker();
  const ctx = { ...baseCtx, recordUsage: tracker.record };

  let totalCandidates = 0;
  let inferredTitle = '';

  const splitSubquestions =
    baseCtx.job.paper?.split_subquestions === undefined ? true : Boolean(baseCtx.job.paper.split_subquestions);

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const progress = Math.max(5, Math.round(((i + 0.5) / pages.length) * 90));
    const stageName = `segment_page_${page.page_no}`;
    const res = await runStage(
      ctx,
      { name: stageName, progress, retries: 1 },
      async (stageCtx) => {
        const { buffer } = await ctx.transport.getPaperPage(ctx.job.id, page.id);
        return runSegmentPage(stageCtx, { rawBuffer: buffer, page, splitSubquestions });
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

export async function handleGenerateVariant(baseCtx) {
  const cfg = getConfig();
  if (cfg.IS_TEXT_MOCK) return mockGenerateVariant(baseCtx);

  const tracker = createUsageTracker();
  const ctx = { ...baseCtx, recordUsage: tracker.record };
  const kp = ctx.job.knowledge_point;
  if (!kp) throw new Error('变式生成任务缺少关联知识点');

  const variant = await runStage(
    ctx,
    { name: 'generate_variant', progress: 35, retries: 1 },
    async (stageCtx) =>
      runGenerateVariant(stageCtx, {
        knowledgePoint: kp,
        mistake: ctx.job.mistake,
        learnerContext: ctx.job.learner_context,
        variantRequest: ctx.job.variant_request,
      }),
  );

  return { result: JSON.stringify(variant) };
}

export async function handleExplainVariant(baseCtx) {
  const cfg = getConfig();
  if (cfg.IS_TEXT_MOCK) return mockExplainVariant(baseCtx);

  const tracker = createUsageTracker();
  const ctx = { ...baseCtx, recordUsage: tracker.record };
  const variant = ctx.job.variant;
  if (!variant) throw new Error('变式视频讲解任务缺少变式题数据');

  const page = await runStage(
    ctx,
    { name: 'explain_variant', progress: 45, retries: 1 },
    async (stageCtx) =>
      runExplainVariant(stageCtx, {
        variant,
        knowledgePoint: ctx.job.knowledge_point,
        learnerContext: ctx.job.learner_context,
      }),
  );

  return { result: JSON.stringify(page) };
}

export async function handleConsolidateMemory(baseCtx) {
  const cfg = getConfig();
  if (cfg.IS_TEXT_MOCK) return mockConsolidateMemory(baseCtx);

  const tracker = createUsageTracker();
  const ctx = { ...baseCtx, recordUsage: tracker.record };
  const result = await runStage(
    ctx,
    { name: 'consolidate_memory', progress: 45, retries: 1 },
    async (stageCtx) =>
      runConsolidateMemory(stageCtx, {
        existingFacts: ctx.job.existing_facts ?? [],
        currentSynthesis: ctx.job.current_synthesis ?? null,
        recentMistakes: ctx.job.recent_mistakes ?? [],
        recentAttempts: ctx.job.recent_attempts ?? [],
        knowledgePoints: ctx.job.knowledge_points ?? [],
      }),
  );
  return { result: JSON.stringify(result) };
}

export const HANDLERS = {
  transcribe: handleTranscribe,
  ocr: handleTranscribe,
  solve: handleSolve,
  explain: handleSolve,
  segment: handleSegment,
  generate_variant: handleGenerateVariant,
  explain_variant: handleExplainVariant,
  consolidate_memory: handleConsolidateMemory,
};
