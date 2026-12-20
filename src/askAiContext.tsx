import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import { resolveEffectivePageContext, shouldResetAskAiForUser, type AskAiPageContextData } from './askAiLogic';

export type AskAiPageContext = AskAiPageContextData;

interface AskAiContextValue {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  pageContext: AskAiPageContext;
  setPageContext: (ctx: AskAiPageContext) => void;
  pendingPrompt: { id: number; text: string; extraCtx?: Partial<AskAiPageContext> } | null;
  consumePendingPrompt: () => void;
  askAbout: (prompt: string, extraCtx?: Partial<AskAiPageContext>) => void;
  sessionResetKey: number;
}

const AskAiContext = createContext<AskAiContextValue | null>(null);

export function AskAiProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [rawPageContext, setRawPageContext] = useState<AskAiPageContext>({});
  const [pendingPrompt, setPendingPrompt] = useState<{
    id: number;
    text: string;
    extraCtx?: Partial<AskAiPageContext>;
  } | null>(null);
  const [sessionResetKey, setSessionResetKey] = useState(0);
  const seqRef = useRef(1);
  const prevUserIdRef = useRef<number | null>(user?.id ?? null);
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((v) => !v), []);

  // B28: 为页面上下文盖上当前路由戳，路由切换后立即失效，不沿用上一页题目
  const setPageContext = useCallback((ctx: AskAiPageContext) => {
    setRawPageContext({ ...ctx, route: ctx.route ?? pathnameRef.current });
  }, []);

  const pageContext = useMemo(
    () => resolveEffectivePageContext(rawPageContext, location.pathname),
    [rawPageContext, location.pathname],
  );

  // 路由变化时清理不属于新页面的旧上下文
  useEffect(() => {
    setRawPageContext((prev) => (prev.route === location.pathname ? prev : {}));
  }, [location.pathname]);

  // 账号登出或切换时，彻底清空侧栏聊天、上下文和待发提示
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (shouldResetAskAiForUser(prevUserIdRef.current, nextUserId)) {
      prevUserIdRef.current = nextUserId;
      setIsOpen(false);
      setRawPageContext({});
      setPendingPrompt(null);
      setSessionResetKey((k) => k + 1);
    }
  }, [user?.id]);

  const askAbout = useCallback((prompt: string, extraCtx?: Partial<AskAiPageContext>) => {
    setIsOpen(true);
    setPendingPrompt({ id: seqRef.current++, text: prompt, extraCtx });
  }, []);

  const consumePendingPrompt = useCallback(() => {
    setPendingPrompt(null);
  }, []);

  // 同步 body class，使主页面像 Chrome 侧边栏一样柔和让出右侧空间
  useEffect(() => {
    document.body.classList.toggle('ask-ai-open', isOpen);
    return () => {
      document.body.classList.remove('ask-ai-open');
    };
  }, [isOpen]);

  // 全局快捷键 Ctrl+K / Cmd+K 呼出或收起「问问 AI」
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((v) => !v);
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  return (
    <AskAiContext.Provider
      value={{
        isOpen,
        open,
        close,
        toggle,
        pageContext,
        setPageContext,
        pendingPrompt,
        consumePendingPrompt,
        askAbout,
        sessionResetKey,
      }}
    >
      {children}
    </AskAiContext.Provider>
  );
}

export function useAskAi() {
  const ctx = useContext(AskAiContext);
  if (!ctx) throw new Error('useAskAi must be used inside AskAiProvider');
  return ctx;
}
