import { config } from './config.mjs';
import { HANDLERS } from './pipeline/handlers.mjs';
import { createHttpAgentClient, JobLostError } from './transport/http-agent-client.mjs';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const transport = createHttpAgentClient({
  appUrl: config.APP_URL,
  token: config.AGENT_TOKEN,
  timeoutMs: config.AGENT_TIMEOUT_MS,
});

let running = true;
const active = new Set();

async function processJob(job) {
  const targetLabel = job.paper_id
    ? `试卷 #${job.paper_id}`
    : job.variant_id
      ? `变式 #${job.variant_id}`
      : job.kp_id && !job.mistake_id
        ? `知识点 #${job.kp_id}`
        : `错题 #${job.mistake_id}`;
  console.log(`[worker] 领取 ${job.kind} 任务 #${job.id}，${targetLabel}`);
  try {
    const handler = HANDLERS[job.kind];
    if (!handler) throw new Error(`不支持的任务类型：${job.kind}`);
    const { result, outputs } = await handler({ job, transport });
    await transport.finish(job.id, { status: 'done', result, error: '', outputs });
    console.log(`[worker] 任务 #${job.id} 已完成`);
  } catch (err) {
    if (err instanceof JobLostError) {
      console.warn(`[worker] ${err.message}`);
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[worker] 任务 #${job.id} 失败：${message}`);
    await transport.finish(job.id, { status: 'failed', result: '', error: message }).catch((finishErr) => {
      console.error(`[worker] 失败状态也没有回传成功：${finishErr instanceof Error ? finishErr.message : String(finishErr)}`);
    });
  }
}

async function main() {
  console.log(`[worker] 连接 ${config.APP_URL}（并发上限 ${config.AGENT_CONCURRENCY}）`);
  console.log(
    `[worker] 文本通道：${
      config.HAS_TEXT_MODEL
        ? `真实模型（${config.LLM_MODEL} @ ${config.LLM_BASE_URL}）`
        : '离线模拟模式（未配置文本模型 Key）'
    }`,
  );
  console.log(
    `[worker] 视觉通道：${
      config.HAS_VISION_MODEL
        ? `真实模型（${config.VISION_MODEL} @ ${config.VISION_BASE_URL}）`
        : config.IS_VISION_MOCK
          ? '离线模拟模式（文本与视觉均未配置）'
          : '未配置（请在项目根目录 .dev.vars 配置 VISION_API_KEY 或 GEMINI_API_KEY）'
    }`,
  );
  let waitingLogged = false;

  while (running) {
    if (active.size >= config.AGENT_CONCURRENCY) {
      await sleep(200);
      continue;
    }

    try {
      const job = await transport.nextJob();
      if (!job) {
        if (!waitingLogged && active.size === 0) {
          console.log('[worker] 等待任务…');
          waitingLogged = true;
        }
        await sleep(config.AGENT_POLL_MS);
        continue;
      }

      waitingLogged = false;
      const promise = processJob(job).finally(() => active.delete(promise));
      active.add(promise);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[worker] ${message}`);
      waitingLogged = false;
      await sleep(config.AGENT_POLL_MS);
    }
  }

  if (active.size > 0) {
    console.log(`[worker] 等待正在处理的 ${active.size} 个任务结束…`);
    await Promise.allSettled([...active]);
  }
  console.log('[worker] 已停止');
}

function shutdown() {
  if (!running) return;
  running = false;
  console.log('\n[worker] 正在停止…');
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
