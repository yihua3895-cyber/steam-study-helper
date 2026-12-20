import { getConfig } from '../config.mjs';

const RETRY_DELAYS_MS = [2000, 5000];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseJsonObject(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('模型输出不是合法的 JSON 对象');
  return JSON.parse(cleaned.slice(start, end + 1));
}

function extractText(rawContent) {
  if (Array.isArray(rawContent)) {
    return rawContent.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return typeof rawContent === 'string' ? rawContent : '';
}

function hasVisionImage(messages) {
  return Array.isArray(messages) && messages.some(
    (m) => Array.isArray(m?.content) && m.content.some((p) => p?.type === 'image_url'),
  );
}

export async function chatCompletion({
  model,
  messages,
  temperature = 0.2,
  maxTokens = 4096,
  reasoningEffort,
  tools,
  responseFormat,
  baseUrl,
  apiKey,
  timeoutMs,
}) {
  const cfg = getConfig();
  const effectiveTimeoutMs = timeoutMs ?? cfg.AI_TIMEOUT_MS;
  const needsVision = hasVisionImage(messages);
  const resolvedBaseUrl = (baseUrl || (needsVision ? cfg.VISION_BASE_URL : cfg.LLM_BASE_URL)).replace(/\/$/, '');
  const resolvedModel = model || (needsVision ? cfg.VISION_MODEL : cfg.LLM_MODEL);
  const resolvedApiKey = apiKey || (needsVision ? cfg.VISION_API_KEY : cfg.LLM_API_KEY);

  if (needsVision && (!resolvedApiKey || /deepseek\.com/i.test(resolvedBaseUrl))) {
    throw new Error(
      '当前未配置可用的视觉模型通道，请在项目根目录 .dev.vars 中配置 VISION_API_KEY / VISION_BASE_URL / VISION_MODEL（如通义千问 VL 或 Gemini），或直接手动输入题干。',
    );
  }
  if (!resolvedApiKey) {
    throw new Error('未配置文本模型 API Key，请在项目根目录 .dev.vars 中配置 DEEPSEEK_API_KEY / LLM_API_KEY / GEMINI_API_KEY');
  }

  const isDeepSeek = /deepseek\.com/i.test(resolvedBaseUrl);
  const normalizedResponseFormat =
    responseFormat && isDeepSeek && responseFormat.type === 'json_schema'
      ? { type: 'json_object' }
      : responseFormat;

  let useResponseFormat = Boolean(normalizedResponseFormat);

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    const payload = {
      model: resolvedModel,
      messages,
      temperature,
      max_tokens: maxTokens,
    };
    if (reasoningEffort && !isDeepSeek) payload.reasoning_effort = reasoningEffort;
    if (tools && tools.length > 0) payload.tools = tools;
    if (useResponseFormat && normalizedResponseFormat) payload.response_format = normalizedResponseFormat;

    let response;
    try {
      response = await fetch(`${resolvedBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${resolvedApiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(effectiveTimeoutMs),
      });
    } catch (err) {
      if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new Error(`模型接口请求超时（>${Math.round(effectiveTimeoutMs / 1000)}秒）`);
      }
      if (attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw err;
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      if (
        response.status === 400 &&
        useResponseFormat &&
        /response_format|json_schema/i.test(detail)
      ) {
        useResponseFormat = false;
        continue;
      }
      if ((response.status === 429 || response.status >= 500) && attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw new Error(`模型接口返回 ${response.status}${detail ? `：${detail.slice(0, 300)}` : ''}`);
    }

    const data = await response.json();
    const choice = data?.choices?.[0];
    const message = choice?.message ?? {};
    const content = extractText(message.content).trim();
    const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    const usage = data?.usage ?? null;
    const finishReason = choice?.finish_reason ?? '';

    if (!content && toolCalls.length === 0) {
      const reason = finishReason ? `（finish_reason=${finishReason}）` : '';
      const hasReasoning = Boolean(message.reasoning_content);
      throw new Error(
        hasReasoning
          ? `模型思考过程耗尽输出长度，未生成正文${reason}`
          : `模型没有返回文本内容${reason}`,
      );
    }

    return { content, toolCalls, usage, finishReason };
  }

  throw new Error('模型接口重试后仍失败');
}

export async function chatJson(opts) {
  const res = await chatCompletion(opts);
  const data = parseJsonObject(res.content);
  return { data, usage: res.usage, finishReason: res.finishReason };
}
