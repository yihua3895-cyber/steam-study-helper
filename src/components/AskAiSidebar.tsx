import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../api';
import { useAskAi, type AskAiPageContext } from '../askAiContext';
import { resolveMessageSaveKpId, type AskAiMessageOrigin } from '../askAiLogic';
import { MathText } from './MathText';
import '../styles/archive.css';

interface ChatMsg {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  saved?: boolean;
  sourceContext?: AskAiMessageOrigin;
}

const STARTER_PROMPTS_DEFAULT = [
  '我最近高频错因主要集中在哪？先补什么最划算？',
  '用沪教版定义给我讲讲含参子集什么时候为空集',
  '基本不等式取不到等号时怎么处理？',
];

export function AskAiSidebar() {
  const location = useLocation();
  const { isOpen, open, close, pageContext, pendingPrompt, consumePendingPrompt, sessionResetKey } = useAskAi();

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [activeExtraCtx, setActiveExtraCtx] = useState<Partial<AskAiPageContext> | undefined>(undefined);
  const msgSeq = useRef(1);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // 路由切换时清理步骤级额外上下文
  useEffect(() => {
    setActiveExtraCtx(undefined);
  }, [location.pathname]);

  // 账号切换或登出时清空侧栏对话历史与输入
  useEffect(() => {
    setMessages([]);
    setInput('');
    setActiveExtraCtx(undefined);
    setErr('');
  }, [sessionResetKey]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isOpen]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const sendMessage = useCallback(
    async (text: string, extraCtx?: Partial<AskAiPageContext>) => {
      const clean = text.trim();
      if (!clean || busy) return;
      setErr('');
      setBusy(true);
      if (extraCtx) setActiveExtraCtx(extraCtx);

      const mergedCtx: AskAiPageContext = {
        ...pageContext,
        ...(extraCtx || {}),
      };
      const origin: AskAiMessageOrigin = {
        kpId: mergedCtx.kpId ?? null,
        pageTitle: mergedCtx.pageTitle || '学习工作台',
        route: location.pathname,
      };

      const userMsg: ChatMsg = { id: msgSeq.current++, role: 'user', content: clean, sourceContext: origin };
      const assistantId = msgSeq.current++;
      const assistantPlaceholder: ChatMsg = {
        id: assistantId,
        role: 'assistant',
        content: '',
        streaming: true,
        sourceContext: origin,
      };

      const historyToSend = [...messages, userMsg].slice(-10).map((m) => ({ role: m.role, content: m.content }));
      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setInput('');

      try {
        const res = await fetch('/api/ai/ask', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            messages: historyToSend,
            pageContext: { ...mergedCtx, route: location.pathname },
          }),
        });

        if (!res.ok || !res.body) {
          const fallback = await res.text().catch(() => '');
          throw new Error(fallback || `请求失败（${res.status}）`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        let acc = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const raw = trimmed.slice(5).trim();
            if (!raw) continue;
            try {
              const evt = JSON.parse(raw) as { delta?: string; done?: boolean; error?: string };
              if (evt.error) throw new Error(evt.error);
              if (evt.delta) {
                acc += evt.delta;
                const snapshot = acc;
                setMessages((prev) =>
                  prev.map((m) => (m.id === assistantId ? { ...m, content: snapshot } : m)),
                );
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('JSON')) {
                throw parseErr;
              }
            }
          }
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: acc || '（AI 未返回内容，请重试）', streaming: false }
              : m,
          ),
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : '提问失败，请稍后重试';
        setErr(msg);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: `抱歉，出了点问题：${msg}`, streaming: false } : m)),
        );
      } finally {
        setBusy(false);
      }
    },
    [busy, messages, pageContext, location.pathname],
  );

  // 响应外部页面点击「问这一步」等触发器
  useEffect(() => {
    if (!pendingPrompt) return;
    const { text, extraCtx } = pendingPrompt;
    consumePendingPrompt();
    void sendMessage(text, extraCtx);
  }, [pendingPrompt, consumePendingPrompt, sendMessage]);

  const saveAsMemory = async (msg: ChatMsg) => {
    const snippet = msg.content.replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!snippet) return;
    try {
      await api('/archive/memory', {
        method: 'POST',
        json: {
          statement: snippet,
          category: 'habit',
          // B28: 按该消息原始上下文保存归属知识点，切到其他页面后不会写错 kp_id
          kp_id: resolveMessageSaveKpId(msg.sourceContext),
        },
      });
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, saved: true } : m)));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const starters = pageContext.variantId
    ? [
        '这道题对应的沪教版教材定义是什么？',
        '给我一点切入启发，但不要告诉我答案',
        '这类题通常有哪些隐含边界要检查？',
      ]
    : pageContext.mistakeId
      ? [
          '帮我看看我原来的错解卡在哪一步？',
          '这道题对应的沪教版教材例题思路是什么？',
          '给我总结一句考场避坑口诀',
        ]
      : STARTER_PROMPTS_DEFAULT;

  if (!isOpen) {
    return (
      <button
        type="button"
        className="ask-ai-fab"
        onClick={open}
        aria-label="打开问问 AI 侧边提问框"
      >
        <span>✦ 问问 AI</span>
        <span className="ask-ai-kbd">Ctrl+K</span>
      </button>
    );
  }

  return (
    <aside className="ask-ai-panel" aria-label="问问 AI 侧边栏">
      <header className="ask-ai-head">
        <div>
          <strong style={{ fontSize: 15 }}>✦ 问问 AI</strong>
          <div className="caption muted">沪教版教材 + 个人学习档案实时答疑</div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {messages.length > 0 && (
            <button
              type="button"
              className="btn btn-text btn-sm"
              onClick={() => {
                setMessages([]);
                setActiveExtraCtx(undefined);
                setErr('');
              }}
            >
              清空
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={close} aria-label="关闭侧边栏">
            关闭
          </button>
        </div>
      </header>

      <div className="ask-ai-context-bar">
        <span>
          当前上下文：<strong>{pageContext.pageTitle || '学习工作台'}</strong>
          {activeExtraCtx?.stepTitle ? ` · ${activeExtraCtx.stepTitle}` : ''}
        </span>
        {pageContext.variantId && <span className="tag">防泄题保护</span>}
      </div>

      <div className="ask-ai-body" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="stack" style={{ gap: 12 }}>
            <div className="hint-box body-sm">
              随时像 Chrome 侧边栏一样向我提问！我会自动感知你正在看的错题、知识点和沪教版教材范围（高一上不超纲）。
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <span className="caption muted">可以这样问：</span>
              {starters.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="style-option"
                  onClick={() => void sendMessage(s)}
                >
                  <span className="body-sm">{s}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`chat-bubble role-${m.role}`}>
              {m.sourceContext && m.sourceContext.route !== location.pathname && (
                <div className="caption muted" style={{ marginBottom: 4 }}>
                  来源：{m.sourceContext.pageTitle}
                </div>
              )}
              {m.role === 'assistant' ? (
                <div className="stack" style={{ gap: 8 }}>
                  <div style={{ whiteSpace: 'pre-wrap' }}>
                    {m.content ? <MathText text={m.content} /> : <span className="muted">思考中…</span>}
                  </div>
                  {!m.streaming && m.content && (
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-text btn-sm"
                        disabled={m.saved}
                        onClick={() => void saveAsMemory(m)}
                      >
                        {m.saved ? '✓ 已存入易错习惯' : '+ 存入我的易错习惯'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
              )}
            </div>
          ))
        )}
        {err && <div className="form-error body-sm">{err}</div>}
      </div>

      <form
        className="ask-ai-foot"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
      >
        <textarea
          ref={inputRef}
          className="input"
          rows={2}
          placeholder="问任何数学概念、某一步为什么这样做、或沪教版教材定义…（Enter 发送）"
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage(input);
            }
          }}
        />
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="caption muted">Esc 关闭 · Shift+Enter 换行</span>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !input.trim()}>
            {busy ? '回复中…' : '发送'}
          </button>
        </div>
      </form>
    </aside>
  );
}
