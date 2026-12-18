import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export interface AskAiPageContext {
  pageTitle?: string;
  mistakeId?: number | null;
  kpId?: number | null;
  variantId?: number | null;
  stepTitle?: string;
  stepDetail?: string;
  selectedText?: string;
}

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
}

const AskAiContext = createContext<AskAiContextValue | null>(null);

export function AskAiProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [pageContext, setPageContextState] = useState<AskAiPageContext>({});
  const [pendingPrompt, setPendingPrompt] = useState<{
    id: number;
    text: string;
    extraCtx?: Partial<AskAiPageContext>;
  } | null>(null);
  const seqRef = useRef(1);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((v) => !v), []);

  const setPageContext = useCallback((ctx: AskAiPageContext) => {
    setPageContextState(ctx);
  }, []);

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
