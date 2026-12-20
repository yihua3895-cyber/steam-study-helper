export interface AskAiPageContextData {
  route?: string;
  pageTitle?: string;
  mistakeId?: number | null;
  kpId?: number | null;
  variantId?: number | null;
  stepTitle?: string;
  stepDetail?: string;
  selectedText?: string;
}

export interface AskAiMessageOrigin {
  kpId: number | null;
  pageTitle: string;
  route: string;
}

/**
 * 路由切换后立即剥离上一页遗留的题目/知识点上下文（B28）：
 * 仅当 pageContext 绑定的 route 与当前路径一致时才生效，否则返回空上下文。
 */
export function resolveEffectivePageContext(
  stored: AskAiPageContextData,
  currentPathname: string,
): AskAiPageContextData {
  if (!stored.route || stored.route !== currentPathname) {
    return {};
  }
  return stored;
}

/** 保存 AI 回答为易错习惯时，始终使用该条消息产生时的原始知识点 kpId，而非切换后的当前页面 kpId（B28）。 */
export function resolveMessageSaveKpId(origin?: AskAiMessageOrigin | null): number | null {
  if (!origin) return null;
  return typeof origin.kpId === 'number' && Number.isInteger(origin.kpId) && origin.kpId > 0 ? origin.kpId : null;
}

/** 账号登出或切换时必须重置侧栏状态与历史聊天（B28）。 */
export function shouldResetAskAiForUser(prevUserId: number | null, nextUserId: number | null): boolean {
  return prevUserId !== nextUserId;
}
