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

export function getConfig() {
  const deepseekKey = (process.env.DEEPSEEK_API_KEY || '').trim();
  const llmKey = (process.env.LLM_API_KEY || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const apiKey = deepseekKey || llmKey || geminiKey;

  const defaultBaseUrl = deepseekKey
    ? 'https://api.deepseek.com'
    : 'https://generativelanguage.googleapis.com/v1beta/openai';
  const defaultModel = deepseekKey ? 'deepseek-chat' : 'gemini-2.5-flash';

  const baseUrl = (
    process.env.DEEPSEEK_BASE_URL ||
    process.env.LLM_BASE_URL ||
    process.env.GEMINI_BASE_URL ||
    defaultBaseUrl
  ).replace(/\/$/, '');
  const model =
    (process.env.DEEPSEEK_MODEL || process.env.LLM_MODEL || process.env.GEMINI_MODEL || defaultModel).trim();

  // 独立视觉模型通道（用于拍照识题 transcribe 与整卷切题 segment）
  const visionApiKey = (process.env.VISION_API_KEY || geminiKey).trim();
  const visionBaseUrl = (
    process.env.VISION_BASE_URL ||
    process.env.GEMINI_BASE_URL ||
    'https://generativelanguage.googleapis.com/v1beta/openai'
  ).replace(/\/$/, '');
  const visionModel = (process.env.VISION_MODEL || process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();

  const concurrency = Math.max(1, Number(process.env.AGENT_CONCURRENCY || 2) || 2);
  return {
    APP_URL: (process.env.APP_URL || 'http://127.0.0.1:8788').replace(/\/$/, ''),
    AGENT_TOKEN: process.env.AGENT_TOKEN || 'local',
    AGENT_POLL_MS: Number(process.env.AGENT_POLL_MS || 1500) || 1500,
    AGENT_TIMEOUT_MS: Number(process.env.AGENT_TIMEOUT_MS || 15_000) || 15_000,
    AI_TIMEOUT_MS: Number(process.env.AI_TIMEOUT_MS || 120_000) || 120_000,
    LLM_API_KEY: apiKey,
    LLM_BASE_URL: baseUrl,
    LLM_MODEL: model,
    VISION_API_KEY: visionApiKey,
    VISION_BASE_URL: visionBaseUrl,
    VISION_MODEL: visionModel,
    GEMINI_API_KEY: apiKey,
    GEMINI_BASE_URL: baseUrl,
    GEMINI_MODEL: model,
    AGENT_CONCURRENCY: concurrency,
    IS_MOCK: !apiKey,
  };
}

export const config = getConfig();
