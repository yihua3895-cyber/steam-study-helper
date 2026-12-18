export class ValidationError extends Error {
  constructor(issues, message) {
    const list = Array.isArray(issues) ? issues : [String(issues)];
    super(message || list.join('；'));
    this.name = 'ValidationError';
    this.issues = list;
  }
}

function mergeUsage(target, usage) {
  if (!usage || typeof usage !== 'object') return;
  target.prompt_tokens += Number(usage.prompt_tokens || 0);
  target.completion_tokens += Number(usage.completion_tokens || 0);
  target.total_tokens += Number(usage.total_tokens || 0);
}

export async function runStage(ctx, { name, progress, retries = 2 }, fn) {
  const started = Date.now();
  const stageUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  let previousIssues = [];
  let attempts = 0;

  await ctx.transport.reportProgress(ctx.job.id, { stage: name, progress });

  const stageCtx = {
    ...ctx,
    recordUsage(usage) {
      mergeUsage(stageUsage, usage);
      if (ctx.recordUsage) ctx.recordUsage(usage);
    },
  };

  for (let attempt = 0; attempt <= retries; attempt++) {
    attempts = attempt + 1;
    try {
      const value = await fn(stageCtx, { attempt, previousIssues });
      await ctx.transport.reportProgress(ctx.job.id, {
        stage: name,
        progress,
        log: {
          stage: name,
          ok: true,
          ms: Date.now() - started,
          attempts,
          usage: stageUsage.total_tokens > 0 ? stageUsage : undefined,
        },
      });
      return value;
    } catch (err) {
      if (err instanceof ValidationError && attempt < retries) {
        previousIssues = err.issues;
        continue;
      }
      await ctx.transport.reportProgress(ctx.job.id, {
        stage: name,
        progress,
        log: {
          stage: name,
          ok: false,
          ms: Date.now() - started,
          attempts,
          usage: stageUsage.total_tokens > 0 ? stageUsage : undefined,
          error: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
        },
      });
      throw err;
    }
  }
}
