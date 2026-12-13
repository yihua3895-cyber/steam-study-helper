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
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const concurrency = Math.max(1, Number(process.env.AGENT_CONCURRENCY || 2) || 2);
  return {
    APP_URL: (process.env.APP_URL || 'http://127.0.0.1:8788').replace(/\/$/, ''),
    AGENT_TOKEN: process.env.AGENT_TOKEN || 'local',
    AGENT_POLL_MS: Number(process.env.AGENT_POLL_MS || 1500) || 1500,
    AGENT_TIMEOUT_MS: Number(process.env.AGENT_TIMEOUT_MS || 15_000) || 15_000,
    AI_TIMEOUT_MS: Number(process.env.AI_TIMEOUT_MS || 120_000) || 120_000,
    GEMINI_API_KEY: geminiApiKey,
    GEMINI_BASE_URL: (
      process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai'
    ).replace(/\/$/, ''),
    GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    AGENT_CONCURRENCY: concurrency,
    IS_MOCK: !geminiApiKey,
  };
}

export const config = getConfig();
