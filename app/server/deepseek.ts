import type { Env } from './lib';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export function resolveLlmConfig(env: Env) {
  const apiKey = (env.DEEPSEEK_API_KEY || env.LLM_API_KEY || env.GEMINI_API_KEY || '').trim();
  const isDeepSeek = Boolean(env.DEEPSEEK_API_KEY) || /deepseek\.com/i.test(env.LLM_BASE_URL || env.DEEPSEEK_BASE_URL || '');
  const baseUrl = (
    env.DEEPSEEK_BASE_URL ||
    env.LLM_BASE_URL ||
    env.GEMINI_BASE_URL ||
    (isDeepSeek ? 'https://api.deepseek.com' : 'https://generativelanguage.googleapis.com/v1beta/openai')
  ).replace(/\/$/, '');
  const model = (
    env.DEEPSEEK_MODEL ||
    env.LLM_MODEL ||
    env.GEMINI_MODEL ||
    (isDeepSeek ? 'deepseek-chat' : 'gemini-2.5-flash')
  ).trim();
  return { apiKey, baseUrl, model, isDeepSeek };
}

export async function callLlmJson<T>(
  env: Env,
  opts: { messages: ChatMessage[]; temperature?: number; maxTokens?: number },
): Promise<T | null> {
  const cfg = resolveLlmConfig(env);
  if (!cfg.apiKey) return null;

  const payload: Record<string, unknown> = {
    model: cfg.model,
    messages: opts.messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens ?? 1024,
    response_format: { type: 'json_object' },
  };

  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${cfg.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`模型接口返回 ${res.status}${detail ? `：${detail.slice(0, 240)}` : ''}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = String(data?.choices?.[0]?.message?.content || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('模型未返回有效 JSON 对象');
  }
  const slice = raw.slice(start, end + 1);
  try {
    return JSON.parse(slice) as T;
  } catch {
    // 模型偶尔在 JSON 字符串内输出未双写反斜杠的 LaTeX（如 \frac、\in、\le），自动补转义后再解析
    const repaired = slice.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
    return JSON.parse(repaired) as T;
  }
}

/** 将 DeepSeek/OpenAI SSE 流透传为轻量化前端 SSE（data: {"delta":"..."} / {"done":true}）。 */
export async function streamLlmSse(
  env: Env,
  opts: { messages: ChatMessage[]; temperature?: number; maxTokens?: number; mockReply?: string },
): Promise<Response> {
  const cfg = resolveLlmConfig(env);
  const encoder = new TextEncoder();

  if (!cfg.apiKey) {
    const fallback =
      opts.mockReply ||
      '当前未配置 DEEPSEEK_API_KEY（本地模拟回复）。请先在 app/.dev.vars 中配置 API Key 后再体验实时流式答疑。';
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: fallback })}\n\n`));
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
        controller.close();
      },
    });
    return new Response(body, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
      },
    });
  }

  const upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${cfg.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: cfg.model,
      messages: opts.messages,
      temperature: opts.temperature ?? 0.35,
      max_tokens: opts.maxTokens ?? 1600,
      stream: true,
    }),
  });

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '');
    const errStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ error: `AI 服务暂时不可用（${upstream.status}）${detail ? `：${detail.slice(0, 120)}` : ''}` })}\n\n`,
          ),
        );
        controller.close();
      },
    });
    return new Response(errStream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' },
    });
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();

  const stream = new ReadableStream({
    async start(controller) {
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload) as {
                choices?: { delta?: { content?: string } }[];
              };
              const delta = parsed?.choices?.[0]?.delta?.content;
              if (delta) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`));
              }
            } catch {
              // 跳过非 JSON 心跳行
            }
          }
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ error: err instanceof Error ? err.message : '流式输出中断' })}\n\n`,
          ),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
    },
  });
}
