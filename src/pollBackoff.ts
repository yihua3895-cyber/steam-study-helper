export const MAX_POLL_RETRIES = 5;
export const MAX_POLL_DELAY_MS = 15_000;

/**
 * 计算下一次轮询延迟（毫秒）：
 * - consecutiveErrors === 0：使用基础间隔 baseMs
 * - 1..maxRetries：指数退避并封顶至 maxDelayMs
 * - > maxRetries：返回 null 暂停自动轮询，等待用户点击「立即重试」
 */
export function computePollBackoffMs(
  baseMs: number,
  consecutiveErrors: number,
  maxRetries = MAX_POLL_RETRIES,
  maxDelayMs = MAX_POLL_DELAY_MS,
): number | null {
  if (consecutiveErrors <= 0) return baseMs;
  if (consecutiveErrors > maxRetries) return null;
  return Math.min(maxDelayMs, Math.round(baseMs * Math.pow(2, consecutiveErrors)));
}
