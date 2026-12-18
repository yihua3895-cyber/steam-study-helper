import { error, readJson, requireUser, str, type Handler } from '../../../server/lib';
import { buildLearnerContext, type PracticeVariantRow } from '../../../server/archive';
import { streamLlmSse, type ChatMessage } from '../../../server/deepseek';
import { findOwnMistake } from '../../../server/mistakes';
import { formatTextbookPrompt, getTextbookForKps, searchTextbook } from '../../../server/textbook';

interface PageContextInput {
  route?: string;
  pageTitle?: string;
  mistakeId?: number | null;
  kpId?: number | null;
  variantId?: number | null;
  stepTitle?: string;
  stepDetail?: string;
  selectedText?: string;
}

const STYLE_PROTOCOL: Record<string, string> = {
  foundation: '【风格协议：基础慢讲】先用通俗语言补足定义和前置公式，推导步幅要细，必要时举一个小例子帮助理解。',
  guided: '【风格协议：引导启发】优先点破切入点与常见卡点，用简短反问帮学生自己想到关键一步，再给清晰推导。',
  concise: '【风格协议：精炼提速】直击关键转化、边界核验与考场避坑口诀，不啰嗦。',
};

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const body =
    (await readJson<{
      messages?: { role?: string; content?: string }[];
      pageContext?: PageContextInput;
    }>(request)) ?? {};

  const rawMsgs = Array.isArray(body.messages) ? body.messages : [];
  const chatHistory: ChatMessage[] = rawMsgs
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-12)
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: str(m.content, 2000).trim(),
    }));

  if (chatHistory.length === 0) return error('请输入你想问的问题');

  const ctx = body.pageContext ?? {};
  const focusKpIds: number[] = [];
  const contextLines: string[] = [];
  let antiSpoiler = false;

  if (ctx.mistakeId && Number.isInteger(Number(ctx.mistakeId))) {
    const m = await findOwnMistake(env, user.id, Number(ctx.mistakeId));
    if (m) {
      for (const k of m.knowledge_points) focusKpIds.push(k.id);
      contextLines.push(
        `【学生正在看的错题】来源：${m.source || `错题 #${m.id}`}`,
        `题干：${m.stem || '（图片题尚未填写题干）'}`,
        m.my_answer ? `学生原错解：${m.my_answer}` : '',
        m.error_note ? `学生自述卡点：${m.error_note}` : '',
        m.correct_answer ? `参考答案：${m.correct_answer}` : '',
      );
    }
  }

  if (ctx.variantId && Number.isInteger(Number(ctx.variantId))) {
    const v = await env.DB.prepare(
      'SELECT * FROM practice_variants WHERE id = ? AND (user_id IS NULL OR user_id = ?)',
    )
      .bind(Number(ctx.variantId), user.id)
      .first<PracticeVariantRow>();
    if (v) {
      focusKpIds.push(v.kp_id);
      antiSpoiler = true;
      contextLines.push(
        `【学生正在做讲思路变式练习】标题：${v.title}`,
        `变式题干：${v.stem}`,
        '⚠️ 防泄题护栏：学生正在独立思考这道变式题，请回答他的概念疑问、教材定义或方法启发，不要直接替他写出本题完整标准答案！',
      );
    }
  }

  if (ctx.kpId && Number.isInteger(Number(ctx.kpId))) {
    focusKpIds.push(Number(ctx.kpId));
    const kp = await env.DB.prepare(
      'SELECT book, chapter, section_code, section_name, name FROM knowledge_points WHERE id = ?',
    )
      .bind(Number(ctx.kpId))
      .first<{ book: string; chapter: string; section_code: string; section_name: string; name: string }>();
    if (kp) {
      contextLines.push(`【当前聚焦知识点】${kp.book} ${kp.section_code} ${kp.section_name} · ${kp.name}`);
    }
  }

  if (ctx.stepTitle || ctx.stepDetail) {
    contextLines.push(`【学生点击追问的步骤】${ctx.stepTitle || ''}：${ctx.stepDetail || ''}`);
  }
  if (ctx.selectedText) {
    contextLines.push(`【学生引用的片段】${str(ctx.selectedText, 600)}`);
  }

  const latestUserQuestion = chatHistory[chatHistory.length - 1]?.content || '';
  const [learnerCtx, extraTextbook] = await Promise.all([
    buildLearnerContext(env, user.id, focusKpIds),
    focusKpIds.length > 0
      ? getTextbookForKps(env, focusKpIds)
      : searchTextbook(env, { q: latestUserQuestion.slice(0, 30), limit: 3 }),
  ]);

  const textbookBlock = formatTextbookPrompt(
    learnerCtx.textbook_entries.length > 0 ? learnerCtx.textbook_entries : extraTextbook,
  );
  const styleProtocol = STYLE_PROTOCOL[learnerCtx.preferences.explain_style] || STYLE_PROTOCOL.guided;

  const memoryBlock = [
    learnerCtx.memory_synthesis.summary_text ? `个人学习画像摘要：${learnerCtx.memory_synthesis.summary_text}` : '',
    learnerCtx.memory_facts.length > 0
      ? `已记录的个人易错习惯：\n${learnerCtx.memory_facts
          .slice(0, 5)
          .map((f) => `- (${f.confidence === 'pinned' ? '重点提醒' : f.confidence === 'recurring' ? '高频' : '待观察'}) ${f.statement}`)
          .join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const systemPrompt = [
    '你是嵌入在「steam学习助手」右侧边栏的随身数学助教（类似 Chrome 侧边「问问 AI」），严格依据上海教育出版社《普通高中教科书·数学》（2020 版）为高中生即时答疑。',
    styleProtocol,
    '回答规范：',
    '1. 简明清晰、直接切入学生此刻困惑，控制在 2~4 个短段落或要点内；公式统一用 $...$ 或 $$...$$ 表示 LaTeX，尽量少用冗长废话。',
    '2. 如涉及教材定义、公式或范围约束，顺手标明沪教版对应章节（如「沪教版《必修第一册》2.2 节」）；高一上严禁超纲使用导数。',
    antiSpoiler ? '3. 当前学生正在变式练习中，严禁直接给出当前变式题的完整解答或最终答案，只做概念澄清与启发引导。' : '',
    textbookBlock,
    memoryBlock ? `【学生个人学习档案】\n${memoryBlock}` : '',
    contextLines.filter(Boolean).length > 0 ? `【当前页面上下文】\n${contextLines.filter(Boolean).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return streamLlmSse(env, {
    messages: [{ role: 'system', content: systemPrompt }, ...chatHistory],
    temperature: 0.35,
    maxTokens: 1400,
    mockReply: `已感知当前页面上下文（本地模拟模式）。你的问题是：「${latestUserQuestion}」。配置 DEEPSEEK_API_KEY 后将实时流式结合沪教版教材与你的学习档案为你解答。`,
  });
};
