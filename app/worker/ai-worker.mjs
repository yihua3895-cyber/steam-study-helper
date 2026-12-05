import { readFileSync } from 'node:fs';

function loadDevVars() {
  try {
    const content = readFileSync('.dev.vars', 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const index = trimmed.indexOf('=');
      if (index <= 0) continue;
      const key = trimmed.slice(0, index).trim();
      const value = trimmed.slice(index + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    // 也可以通过环境变量直接提供 AGENT_TOKEN。
  }
}

loadDevVars();

const APP_URL = (process.env.APP_URL || 'http://127.0.0.1:8788').replace(/\/$/, '');
const AGENT_TOKEN = process.env.AGENT_TOKEN || 'local';
const POLL_MS = Number(process.env.AGENT_POLL_MS || 1500);
const MODEL_BASE_URL = (process.env.AI_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(
  /\/$/,
  '',
);
const MODEL_NAME = process.env.AI_MODEL || 'qwen-plus';
const VISION_MODEL_NAME = process.env.AI_VISION_MODEL || 'qwen-vl-max';
const MODEL_API_KEY = process.env.AI_API_KEY || '';
const OCR_FIELDS = ['source', 'stem', 'my_answer', 'correct_answer', 'notes'];

let running = true;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function knowledgePointText(mistake) {
  return (mistake.knowledge_points ?? []).map((item) => `${item.chapter} · ${item.name}`).join('；');
}

function mockExplain(mistake) {
  const source = mistake.source || '未填写来源';
  const points = knowledgePointText(mistake) || '还没有标注知识点';
  const cause = (mistake.error_causes ?? []).join('、') || '还没有选择错因';
  const note = mistake.error_note || '还没有补充卡点说明';

  return [
    '【本地模拟讲解】',
    '',
    `题目：${source}`,
    `知识点：${points}`,
    `当前记录的错因：${cause}`,
    `卡在哪里：${note}`,
    '',
    '建议按下面的顺序重新做一遍：',
    '1. 先不看答案，把题目中的已知条件和需要求的量分别写出来。',
    '2. 检查是否遗漏定义域或限制条件。遇到分式时，分母不能为 $0$。',
    '3. 把当前卡住的那一步单独写成一个小问题，确认它使用了哪个定义、公式或定理。',
    '4. 完成订正后，隔一天遮住答案再做一次。',
    '',
    '说明：这是本地模拟 worker 生成的内容，用来验证“任务创建 → worker 领取 → 结果回传 → 页面展示”的完整流程，不是正式模型答案。',
  ].join('\n');
}

function promptFor(mistake) {
  return [
    `题目来源：${mistake.source || '未填写'}`,
    `题干：${mistake.stem || '未填写'}`,
    `学生答案：${mistake.my_answer || '未填写'}`,
    `正确答案：${mistake.correct_answer || '未填写'}`,
    `错因：${(mistake.error_causes ?? []).join('、') || '未填写'}`,
    `卡点说明：${mistake.error_note || '未填写'}`,
    `订正过程：${mistake.correction || '未填写'}`,
    `知识点：${knowledgePointText(mistake) || '未填写'}`,
  ].join('\n');
}

async function chatCompletion({ model, messages, maxTokens, temperature }) {
  const response = await fetch(`${MODEL_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${MODEL_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`模型接口返回 ${response.status}${detail ? `：${detail.slice(0, 300)}` : ''}`);
  }
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('模型没有返回文本内容');
  return content.trim();
}

async function simulate(result) {
  await sleep(800 + Math.random() * 700);
  return result;
}

async function explain(job) {
  if (!MODEL_API_KEY) return simulate(mockExplain(job.mistake));
  return chatCompletion({
    model: MODEL_NAME,
    temperature: 0.2,
    maxTokens: 1200,
    messages: [
      {
        role: 'system',
        content:
          '你是高中数学错题辅导助手。请用中文给出简洁、可核对的思路讲解，先指出学生卡点，再给重做步骤。公式使用 $...$，不要编造题目中不存在的信息。',
      },
      { role: 'user', content: promptFor(job.mistake) },
    ],
  });
}

function mockRecognize(job) {
  return {
    source: job.mistake.source,
    stem: '【本地模拟识别】这里会显示从照片识别出的题干，例如：解不等式 $\\frac{x-3}{x+1} \\le 0$。',
    my_answer: '',
    correct_answer: '',
    kp_ids: [],
    notes: '未配置 AI_API_KEY，这是用于验证流程的模拟结果，没有读取照片内容。',
  };
}

async function imageDataUrl(jobId, imageId) {
  const response = await agentRequest(`/jobs/${jobId}/images/${imageId}`);
  if (!response.ok) throw new Error(`读取图片 #${imageId} 失败：HTTP ${response.status}`);
  const type = response.headers.get('content-type') || 'image/jpeg';
  const data = Buffer.from(await response.arrayBuffer()).toString('base64');
  return `data:${type};base64,${data}`;
}

function parseJsonObject(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('识别结果不是 JSON');
  return JSON.parse(text.slice(start, end + 1));
}

/** 只保留约定字段，并丢弃知识点列表之外的 id。 */
function normalizeDraft(raw, knowledgePoints) {
  const validIds = new Set(knowledgePoints.map((item) => item.id));
  const draft = Object.fromEntries(
    OCR_FIELDS.map((field) => [field, typeof raw?.[field] === 'string' ? raw[field].trim() : '']),
  );
  draft.kp_ids = Array.isArray(raw?.kp_ids) ? [...new Set(raw.kp_ids.map(Number))].filter((id) => validIds.has(id)).slice(0, 3) : [];
  if (!draft.stem) throw new Error('没有从照片中识别出题干');
  return draft;
}

async function recognize(job) {
  const knowledgePoints = job.knowledge_points ?? [];
  if (!MODEL_API_KEY) return JSON.stringify(await simulate(mockRecognize(job)));

  const images = [];
  for (const imageId of job.mistake.image_ids) images.push(await imageDataUrl(job.id, imageId));
  const catalog = knowledgePoints.map((item) => `${item.id}：${item.chapter} · ${item.name}`).join('\n');
  const content = await chatCompletion({
    model: VISION_MODEL_NAME,
    temperature: 0,
    maxTokens: 2000,
    messages: [
      {
        role: 'system',
        content: [
          '你是高中数学试卷识别助手。照片中是一道学生做错的题，可能分布在多张照片里。',
          '只输出一个 JSON 对象，不要输出其他文字。字段：',
          'source：照片中能看到的试卷名称和题号，看不到则为空字符串；',
          'stem：逐字转写完整题干，包括选项，选项各占一行，数学公式用 $...$ 写成 LaTeX；',
          'my_answer：学生写下或勾选的答案与过程，看不到则为空字符串；',
          'correct_answer：照片上明确给出的正确答案或批改订正，不要自己解题，看不到则为空字符串；',
          'kp_ids：从知识点列表中选择最相关的不超过 3 个 id，数组形式；',
          'notes：看不清或不确定的地方，尤其是分式、上下标、根号、区间端点和正负号，没有则为空字符串。',
          '不要编造照片中没有的内容。',
        ].join('\n'),
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: `学生已填写的题目来源：${job.mistake.source || '无'}\n知识点列表：\n${catalog || '无'}` },
          ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
        ],
      },
    ],
  });
  return JSON.stringify(normalizeDraft(parseJsonObject(content), knowledgePoints));
}

const HANDLERS = { explain, ocr: recognize };

async function agentRequest(path, init = {}) {
  return fetch(`${APP_URL}/api/agent${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${AGENT_TOKEN}`,
      ...(init.headers || {}),
    },
  });
}

async function finish(jobId, status, result, error) {
  const response = await agentRequest(`/jobs/${jobId}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status, result, error }),
  });
  if (!response.ok) throw new Error(`回传任务失败：HTTP ${response.status}`);
}

async function workOnce() {
  const response = await agentRequest('/next');
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`领取任务失败：HTTP ${response.status}${detail ? ` ${detail.slice(0, 200)}` : ''}`);
  }
  const data = await response.json();
  if (!data.job) return false;

  const { job } = data;
  console.log(`[worker] 领取${job.kind}任务 #${job.id}，错题 #${job.mistake_id}`);
  try {
    const handler = HANDLERS[job.kind];
    if (!handler) throw new Error(`不支持的任务类型：${job.kind}`);
    const result = await handler(job);
    await finish(job.id, 'done', result, '');
    console.log(`[worker] 任务 #${job.id} 已完成`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[worker] 任务 #${job.id} 失败：${message}`);
    await finish(job.id, 'failed', '', message).catch((finishError) => {
      console.error(`[worker] 失败状态也没有回传成功：${finishError}`);
    });
  }
  return true;
}

async function main() {
  console.log(`[worker] 连接 ${APP_URL}`);
  console.log(
    `[worker] 模式：${MODEL_API_KEY ? `真实模型（讲解 ${MODEL_NAME}，识别 ${VISION_MODEL_NAME}）` : '本地模拟模型'}`,
  );
  let waitingLogged = false;

  while (running) {
    try {
      const worked = await workOnce();
      if (!worked && !waitingLogged) {
        console.log('[worker] 等待任务…');
        waitingLogged = true;
      }
      if (worked) waitingLogged = false;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[worker] ${message}`);
      waitingLogged = false;
    }
    await sleep(POLL_MS);
  }
}

process.on('SIGINT', () => {
  running = false;
  console.log('\n[worker] 正在停止…');
});

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
