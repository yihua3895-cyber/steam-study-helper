import { readFileSync } from 'node:fs';

export function loadDevVars(filePath = '.dev.vars') {
  try {
    const content = readFileSync(filePath, 'utf8');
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
    // 也可以通过环境变量直接提供配置。
  }
}

loadDevVars();

export function resolveChannelsFromEnv(envObj = process.env) {
  const deepseekKey = (envObj.DEEPSEEK_API_KEY || '').trim();
  const llmKey = (envObj.LLM_API_KEY || '').trim();
  const geminiKey = (envObj.GEMINI_API_KEY || '').trim();
  const apiKey = deepseekKey || llmKey || geminiKey;

  const defaultBaseUrl = deepseekKey
    ? 'https://api.deepseek.com'
    : 'https://generativelanguage.googleapis.com/v1beta/openai';
  const defaultModel = deepseekKey ? 'deepseek-chat' : 'gemini-2.5-flash';

  const baseUrl = (
    envObj.DEEPSEEK_BASE_URL ||
    envObj.LLM_BASE_URL ||
    envObj.GEMINI_BASE_URL ||
    defaultBaseUrl
  ).replace(/\/$/, '');
  const model =
    (envObj.DEEPSEEK_MODEL || envObj.LLM_MODEL || envObj.GEMINI_MODEL || defaultModel).trim();

  // 独立视觉模型通道（用于拍照识题 transcribe 与整卷切题 segment）
  const visionApiKey = (envObj.VISION_API_KEY || geminiKey).trim();
  const visionBaseUrl = (
    envObj.VISION_BASE_URL ||
    envObj.GEMINI_BASE_URL ||
    'https://generativelanguage.googleapis.com/v1beta/openai'
  ).replace(/\/$/, '');
  const visionModel = (envObj.VISION_MODEL || envObj.GEMINI_MODEL || 'gemini-2.5-flash').trim();

  const HAS_TEXT_MODEL = Boolean(apiKey);
  const HAS_VISION_MODEL = Boolean(visionApiKey && !/deepseek\.com/i.test(visionBaseUrl));
  const IS_TEXT_MOCK = !HAS_TEXT_MODEL;
  // 只有文本和视觉都未配置时才走离线模拟视觉；若只配了文本模型，视觉任务应明确提示缺视觉通道而非悄悄走模拟
  const IS_VISION_MOCK = !HAS_VISION_MODEL && !HAS_TEXT_MODEL;

  return {
    LLM_API_KEY: apiKey,
    LLM_BASE_URL: baseUrl,
    LLM_MODEL: model,
    VISION_API_KEY: visionApiKey,
    VISION_BASE_URL: visionBaseUrl,
    VISION_MODEL: visionModel,
    GEMINI_API_KEY: apiKey,
    GEMINI_BASE_URL: baseUrl,
    GEMINI_MODEL: model,
    HAS_TEXT_MODEL,
    HAS_VISION_MODEL,
    IS_TEXT_MOCK,
    IS_VISION_MOCK,
    IS_MOCK: !HAS_TEXT_MODEL && !HAS_VISION_MODEL,
  };
}

export function getConfig(envObj = process.env) {
  const channels = resolveChannelsFromEnv(envObj);
  const concurrency = Math.max(1, Number(envObj.AGENT_CONCURRENCY || 2) || 2);
  return {
    APP_URL: (envObj.APP_URL || 'http://127.0.0.1:8788').replace(/\/$/, ''),
    AGENT_TOKEN: envObj.AGENT_TOKEN || 'local',
    AGENT_POLL_MS: Number(envObj.AGENT_POLL_MS || 1500) || 1500,
    AGENT_TIMEOUT_MS: Number(envObj.AGENT_TIMEOUT_MS || 15_000) || 15_000,
    AI_TIMEOUT_MS: Number(envObj.AI_TIMEOUT_MS || 120_000) || 120_000,
    AGENT_CONCURRENCY: concurrency,
    ...channels,
  };
}

export const config = getConfig();
