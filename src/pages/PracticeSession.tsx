import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  MASTERY_LABEL,
  parseExplainPage,
  sanitizeExplainPage,
  TEXTBOOK_TYPE_LABEL,
  type AiJob,
  type ExplainPageData,
  type PracticeChatResponse,
  type PracticeDialogTurn,
  type PracticeVariantDetail,
  type PracticeVariantSummary,
} from '../api';
import { useAskAi } from '../askAiContext';
import { ExplainVideoPlayer } from '../components/ExplainVideoPlayer';
import { MathText } from '../components/MathText';
import { useTheme } from '../theme';
import { MasteryBadge } from './LearningArchive';
import '../styles/archive.css';
import '../styles/explain.css';

const VERDICT_LABEL: Record<string, string> = {
  pass: '✓ 思路到位 · 已过关',
  partial: '差一点边界 · 补一句就过',
  stuck: '给个启发',
  gave_up: '已查看参考思路与解析',
};

export function PracticeListPage() {
  const { setPageContext } = useAskAi();
  const [items, setItems] = useState<PracticeVariantSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [tierFilter, setTierFilter] = useState<'all' | 'basic' | 'deep'>('all');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [err, setErr] = useState('');

  const loadVariants = useCallback(async (targetPage: number, append: boolean, tier: 'all' | 'basic' | 'deep') => {
    const params = new URLSearchParams({ page: String(targetPage), limit: '50' });
    if (tier !== 'all') params.set('tier', tier);
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const r = await api<{ items: PracticeVariantSummary[]; total?: number; has_more?: boolean }>(
        `/practice/variants?${params}`,
      );
      setItems((prev) => {
        if (!append) return r.items;
        const seen = new Set(prev.map((v) => v.id));
        return [...prev, ...r.items.filter((v) => !seen.has(v.id))];
      });
      setTotal(typeof r.total === 'number' ? r.total : r.items.length);
      setPage(targetPage);
      setHasMore(Boolean(r.has_more));
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    setPageContext({ pageTitle: '变式思路题库' });
    void loadVariants(1, false, tierFilter);
  }, [setPageContext, loadVariants, tierFilter]);

  return (
    <div className="container page stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <p className="caption-upper">IDEA-FIRST VARIANT PRACTICE</p>
          <h1 className="display-lg">讲思路变式库</h1>
          <p className="muted">
            不用埋头算完整道题！用自己的话向 AI 讲清核心转化思路与易错边界，AI 认可即可过关并更新学习档案。
          </p>
        </div>
        <Link to="/archive" className="btn btn-secondary">
          返回学习档案
        </Link>
      </div>

      <div className="row" style={{ gap: 8 }}>
        {(['all', 'basic', 'deep'] as const).map((t) => (
          <button
            key={t}
            type="button"
            className={`btn btn-sm ${tierFilter === t ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTierFilter(t)}
          >
            {t === 'all' ? `全部 (${total})` : t === 'basic' ? '基础讲思路' : '深度变式（支持视频）'}
          </button>
        ))}
      </div>

      {err && <div className="card form-error">{err}</div>}
      {loading ? (
        <div className="loading">加载变式题库中…</div>
      ) : (
        <>
          <div className="rec-grid">
            {items.map((v) => (
              <article key={v.id} className="rec-card">
                <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                  <span className="caption muted">{v.chapter}</span>
                  <div className="row" style={{ gap: 6 }}>
                    <span className={`tier-pill tier-${v.tier}`}>{v.tier === 'deep' ? '深度思路' : '轻快思路'}</span>
                    {v.has_video && <span className="tier-pill tier-video">含视频讲解</span>}
                  </div>
                </div>
                <div className="title-sm">{v.title}</div>
                <div className="body-sm muted">
                  <MathText text={v.stem.slice(0, 120)} />
                </div>
                <div className="row" style={{ marginTop: 'auto', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="caption muted">
                    {v.variant_kind === 'followup' ? '隔日变式' : '即时变式'} · {v.origin === 'ai' ? 'AI 专属' : '沪教版精编'}
                  </span>
                  <Link to={`/practice/${v.id}`} className="btn btn-primary btn-sm">
                    去讲思路
                  </Link>
                </div>
              </article>
            ))}
          </div>
          {hasMore && (
            <div style={{ textAlign: 'center', marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={loadingMore}
                onClick={() => void loadVariants(page + 1, true, tierFilter)}
              >
                {loadingMore ? '正在加载更多…' : `加载更多（已显示 ${items.length} / 共 ${total} 道）`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function PracticeSessionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const variantId = Number(id);
  const { setPageContext, askAbout } = useAskAi();

  const [detail, setDetail] = useState<PracticeVariantDetail | null>(null);
  const [turns, setTurns] = useState<PracticeDialogTurn[]>([]);
  const [hasMoreTurns, setHasMoreTurns] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const [showTextbook, setShowTextbook] = useState(false);
  const { theme } = useTheme();

  const [outcome, setOutcome] = useState<PracticeChatResponse | null>(null);
  const [explainPage, setExplainPage] = useState<ExplainPageData | null>(null);
  const [activeVideoStep, setActiveVideoStep] = useState(0);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoNotice, setVideoNotice] = useState('');
  const [savingMistake, setSavingMistake] = useState(false);
  const [savedMistakeId, setSavedMistakeId] = useState<number | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  const loadVariant = useCallback(async () => {
    if (!Number.isInteger(variantId) || variantId <= 0) {
      setErr('变式题编号不正确');
      return;
    }
    try {
      const r = await api<PracticeVariantDetail>(`/practice/variants/${variantId}`);
      setDetail(r);
      setTurns(r.dialog_turns ?? []);
      setHasMoreTurns(Boolean(r.has_more_turns));
      setOutcome(r.finished ? (r.last_outcome ?? null) : null);
      setExplainPage(r.explain_page ? sanitizeExplainPage(r.explain_page) : null);
      setActiveVideoStep(0);
      setVideoNotice('');
      setSavedMistakeId(null);
      setErr('');
      setPageContext({
        pageTitle: `讲思路：${r.variant.title}`,
        variantId: r.variant.id,
        kpId: r.variant.kp_id,
      });
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [variantId, setPageContext]);

  useEffect(() => {
    void loadVariant();
  }, [loadVariant]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, sending]);

  const sendIdea = async (text: string) => {
    if (!detail) return;
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    setErr('');

    const optimisticTurn: PracticeDialogTurn = {
      id: Date.now(),
      role: 'user',
      content: clean,
      verdict: '',
      created_at: new Date().toISOString(),
    };
    setTurns((prev) => [...prev, optimisticTurn]);
    setInput('');

    try {
      const res = await api<PracticeChatResponse>(`/practice/variants/${detail.variant.id}/chat`, {
        method: 'POST',
        json: { message: clean },
      });
      const aiTurn: PracticeDialogTurn = {
        id: Date.now() + 1,
        role: 'assistant',
        content: res.reply,
        verdict: res.verdict,
        created_at: new Date().toISOString(),
      };
      setTurns((prev) => [...prev, aiTurn]);
      setOutcome(res);
      if (res.explain_page) {
        setExplainPage(sanitizeExplainPage(res.explain_page));
        setActiveVideoStep(0);
      }
      if (res.mastery) {
        setDetail((prev) => (prev ? { ...prev, mastery_state: res.mastery!.to_state } : prev));
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const giveUpAndReveal = async () => {
    if (!detail || sending) return;
    setSending(true);
    setErr('');
    try {
      const res = await api<PracticeChatResponse>(`/practice/variants/${detail.variant.id}/chat`, {
        method: 'POST',
        json: { action: 'give_up' },
      });
      setTurns((prev) => [
        ...prev,
        {
          id: Date.now(),
          role: 'assistant',
          content: res.reply,
          verdict: 'stuck',
          created_at: new Date().toISOString(),
        },
      ]);
      setOutcome(res);
      if (res.explain_page) {
        setExplainPage(sanitizeExplainPage(res.explain_page));
        setActiveVideoStep(0);
      }
      if (res.mastery) {
        setDetail((prev) => (prev ? { ...prev, mastery_state: res.mastery!.to_state } : prev));
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const loadOlderTurns = async () => {
    if (!detail || loadingOlder || !hasMoreTurns || turns.length === 0) return;
    const oldestId = turns[0]?.id;
    if (!oldestId) return;
    setLoadingOlder(true);
    try {
      const r = await api<PracticeVariantDetail>(`/practice/variants/${detail.variant.id}?before_id=${oldestId}&limit=30`);
      const older = r.dialog_turns ?? [];
      setTurns((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...older.filter((t) => !seen.has(t.id)), ...prev];
      });
      setHasMoreTurns(Boolean(r.has_more_turns));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoadingOlder(false);
    }
  };

  const resetDialog = async () => {
    if (!detail) return;
    try {
      await api(`/practice/variants/${detail.variant.id}/chat`, {
        method: 'POST',
        json: { action: 'reset' },
      });
      setTurns([]);
      setHasMoreTurns(false);
      setDetail((prev) => (prev ? { ...prev, session_status: 'active', finished: false, last_outcome: null } : prev));
      setOutcome(null);
      setExplainPage(null);
      setSavedMistakeId(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const saveToMistakeBook = async () => {
    if (!detail || savingMistake) return;
    setSavingMistake(true);
    setErr('');
    try {
      const userNotes = turns
        .filter((t) => t.role === 'user')
        .map((t) => t.content)
        .join('；');
      const r = await api<{ item: { id: number } }>('/mistakes', {
        method: 'POST',
        json: {
          source: `变式练习 · ${detail.variant.title}`,
          stem: detail.variant.stem,
          my_answer: userNotes.slice(0, 500),
          correct_answer: outcome?.reference_solution || '',
          error_causes: ['方法不会'],
          error_note: outcome?.missing_points?.length
            ? `遗漏要点：${outcome.missing_points.join('、')}`
            : '变式讲思路卡壳，待结合教材复盘',
          correction: outcome?.reference_solution || '',
          status: 'todo',
          kp_ids: [detail.variant.kp_id],
        },
      });
      setSavedMistakeId(r.item.id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSavingMistake(false);
    }
  };

  const generateVideoExplain = async () => {
    if (!detail) return;
    setVideoBusy(true);
    setVideoNotice('正在提交互动视频讲解生成任务，等待本地 Worker 处理…');
    try {
      const created = await api<{ job: AiJob }>('/practice/generate', {
        method: 'POST',
        json: { kind: 'explain_variant', variant_id: detail.variant.id },
      });
      const jobId = created.job?.id;
      if (!jobId) throw new Error('未能创建视频讲解任务');

      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const polled = await api<{ job: AiJob }>(`/jobs/${jobId}`);
        if (polled.job.status === 'done') {
          const parsed = parseExplainPage(polled.job.result);
          if (!parsed) {
            throw new Error('互动讲解数据格式异常，请稍后重试生成');
          }
          setExplainPage(parsed);
          setActiveVideoStep(0);
          setVideoNotice('');
          return;
        }
        if (polled.job.status === 'failed') {
          throw new Error(polled.job.error || '生成互动视频讲解失败');
        }
      }
      setVideoNotice('任务仍在排队中（请确认本地 ai:worker 已启动），稍后刷新即可观看。');
    } catch (e) {
      setVideoNotice((e as Error).message);
    } finally {
      setVideoBusy(false);
    }
  };

  if (err && !detail) {
    return (
      <div className="container page">
        <div className="card form-error">{err}</div>
      </div>
    );
  }
  if (!detail) return <div className="loading">正在加载变式练习…</div>;

  const { variant, knowledge_point } = detail;
  const isFinished =
    Boolean(outcome?.finished) ||
    Boolean(detail.finished) ||
    detail.session_status === 'passed' ||
    detail.session_status === 'gave_up';
  const quickChips = variant.quick_chips ?? [];
  const textbookEntries = detail.textbook_entries ?? [];

  return (
    <div className="container page practice-shell stack" style={{ gap: 20 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <Link to="/archive" className="btn btn-text">
          ← 返回学习档案
        </Link>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="tier-pill tier-basic">口述思路 · 免完整计算</span>
          {variant.has_video && <span className="tier-pill tier-video">含互动视频讲解</span>}
          <MasteryBadge state={detail.mastery_state} />
        </div>
      </div>

      {/* 题干与沪教版教材速查 */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span className="caption muted">
            {knowledge_point
              ? `${knowledge_point.book || '沪教版·必修第一册'} ${knowledge_point.section_code || ''} ${knowledge_point.section_name || knowledge_point.chapter} · ${knowledge_point.name}`
              : '变式讲思路'}
          </span>
          <span className="tag">
            {variant.variant_kind === 'followup' ? '隔日变式' : '即时变式'} · {variant.origin === 'ai' ? 'AI 专属' : '沪教版精编'}
          </span>
        </div>

        <h1 className="title-lg" style={{ margin: 0 }}>
          {variant.title}
        </h1>
        <div style={{ fontSize: 16, lineHeight: 1.8 }}>
          <MathText text={variant.stem} />
        </div>

        <div className="row" style={{ gap: 10, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--hairline-soft)' }}>
          {textbookEntries.length > 0 && (
            <button
              type="button"
              className="btn btn-text btn-sm"
              onClick={() => setShowTextbook((v) => !v)}
            >
              {showTextbook ? '收起沪教版教材定义 ▲' : `查看沪教版教材依据（${textbookEntries.length}） ▼`}
            </button>
          )}
          <button
            type="button"
            className="btn btn-text btn-sm"
            onClick={() => askAbout('这道题对应的沪教版教材概念怎么理解？（不要直接告诉我本题答案）')}
          >
            ✦ 侧边问问 AI 概念
          </button>
        </div>

        {showTextbook && textbookEntries.length > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            {textbookEntries.map((tb) => (
              <div key={tb.id} className="textbook-card">
                <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                  <strong className="body-sm">
                    [{TEXTBOOK_TYPE_LABEL[tb.entry_type]}] {tb.title}
                  </strong>
                  <span className="caption muted">{tb.page_ref}</span>
                </div>
                <div className="body-sm">
                  <MathText text={tb.content} />
                </div>
                {tb.scope_guard && <div className="caption" style={{ color: 'var(--text-primary-accent)' }}>范围提醒：{tb.scope_guard}</div>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 核心交互区：讲思路对话窗口 */}
      <section className="idea-chat-box">
        <div className="idea-chat-messages" ref={scrollRef}>
          <div className="chat-bubble role-assistant">
            <strong>AI 思路考官：</strong>
            不用把整道题算完！直接用自己的话告诉我：<strong>这道题打算怎么转化、要盯紧哪些易错边界？</strong>
            只要核心思路对，立刻过关。
          </div>

          {hasMoreTurns && (
            <div style={{ textAlign: 'center', marginBottom: 8 }}>
              <button type="button" className="btn btn-text btn-sm" disabled={loadingOlder} onClick={() => void loadOlderTurns()}>
                {loadingOlder ? '加载中…' : '加载更早对话记录'}
              </button>
            </div>
          )}
          {turns.map((t) => (
            <div
              key={t.id}
              className={`chat-bubble role-${t.role}${t.verdict ? ` verdict-${t.verdict}` : ''}`}
            >
              {t.role === 'assistant' && t.verdict && (
                <div className="caption" style={{ fontWeight: 600, marginBottom: 4, color: t.verdict === 'pass' ? 'var(--text-success)' : 'var(--text-amber)' }}>
                  {VERDICT_LABEL[t.verdict]}
                </div>
              )}
              <div style={{ whiteSpace: 'pre-wrap' }}>
                <MathText text={t.content} />
              </div>
            </div>
          ))}

          {sending && (
            <div className="chat-bubble role-assistant muted">正在评估你的思路…</div>
          )}
        </div>

        {/* 快捷思路短语片（降低打字负担） */}
        {!isFinished && quickChips.length > 0 && (
          <div className="idea-chips">
            <span className="caption muted" style={{ alignSelf: 'center' }}>
              点选拼接思路：
            </span>
            {quickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                className="idea-chip"
                disabled={sending}
                onClick={() => setInput((prev) => (prev ? `${prev}；${chip}` : chip))}
              >
                + {chip}
              </button>
            ))}
          </div>
        )}

        {!isFinished ? (
          <form
            className="idea-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void sendIdea(input);
            }}
          >
            <textarea
              className="input"
              rows={3}
              placeholder="比如：先分空集和非空集讨论，空集时左端点大于右端点，非空时两端点都落在 B 里并验算边界…（Enter 提交）"
              value={input}
              disabled={sending}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendIdea(input);
                }
              }}
            />
            {err && <div className="form-error body-sm">{err}</div>}
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn btn-text btn-sm"
                disabled={sending}
                onClick={() => void giveUpAndReveal()}
              >
                确实没思路，直接看参考思路与解析
              </button>
              <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
                {sending ? 'AI 评估中…' : '告诉 AI 我的思路'}
              </button>
            </div>
          </form>
        ) : (
          <div className="idea-composer">
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <span className="body-sm" style={{ color: 'var(--text-success)', fontWeight: 500 }}>
                本次思路检验已完成！不用再重复算一遍啦。
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void resetDialog()}>
                清空对话重讲一遍
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 通过或查看解析后的掌握度更新卡 + 参考解答 + 一键入错题本 */}
      {outcome && (outcome.finished || outcome.mastery) && (
        <section className="card-dark stack" style={{ gap: 12 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <span className="caption-upper" style={{ color: 'var(--on-dark-soft)', margin: 0 }}>
              {outcome.is_mock ? '离线模拟演示反馈（不计入正式学习档案）' : '学习档案更新反馈'}
            </span>
            {outcome.mastery && (
              <span className="body-sm" style={{ color: 'var(--text-amber)', fontWeight: 600 }}>
                {MASTERY_LABEL[outcome.mastery.from_state]} → {MASTERY_LABEL[outcome.mastery.to_state]}
              </span>
            )}
          </div>

          {outcome.mastery && (
            <p className="body-sm" style={{ color: 'var(--on-dark)', margin: 0 }}>
              {outcome.mastery.reason}
            </p>
          )}

          {outcome.reference_solution && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 'var(--r-md)',
                background: 'var(--surface-dark-inset)',
                color: 'var(--on-dark)',
              }}
              className="body-sm"
            >
              <strong style={{ color: 'var(--text-teal)' }}>完整参考收尾：</strong>
              <MathText text={outcome.reference_solution} />
            </div>
          )}

          <div className="row" style={{ gap: 10, paddingTop: 4, flexWrap: 'wrap' }}>
            <Link to="/archive" className="btn btn-primary btn-sm">
              返回学习档案
            </Link>
            {outcome.verdict !== 'pass' && (
              savedMistakeId ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => navigate(`/mistakes/${savedMistakeId}`)}
                >
                  ✓ 已收入错题本，去查看 →
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={savingMistake}
                  onClick={() => void saveToMistakeBook()}
                >
                  {savingMistake ? '收录中…' : '+ 一键收入错题本'}
                </button>
              )
            )}
            {!explainPage && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={videoBusy}
                onClick={() => void generateVideoExplain()}
              >
                {videoBusy ? '正在生成互动视频讲解…' : 'AI 生成互动视频讲解'}
              </button>
            )}
          </div>
          {videoNotice && (
            <p className="body-sm" style={{ color: 'var(--text-amber)', margin: 0 }}>
              {videoNotice}
            </p>
          )}
        </section>
      )}

      {/* 深度题互动视频讲解播放器 */}
      {isFinished && explainPage && (
        <section className="video-embed-box">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <p className="caption-upper" style={{ margin: 0 }}>
                INTERACTIVE VISUAL EXPLANATION
              </p>
              <h2 className="title-md" style={{ margin: '2px 0 0' }}>
                {explainPage.title} · 互动视频精讲
              </h2>
            </div>
            <span className="tier-pill tier-video">点击步骤联动画面</span>
          </div>

          {explainPage.summary && (
            <div className="hint-box body-sm">
              <MathText text={explainPage.summary} />
            </div>
          )}

          {explainPage.visual && (
            <ExplainVideoPlayer
              visual={explainPage.visual}
              steps={explainPage.steps}
              activeStep={activeVideoStep}
              onStepChange={setActiveVideoStep}
              themeKey={theme}
            />
          )}

          <div className="stack" style={{ gap: 8 }}>
            {explainPage.steps.map((st, idx) => (
              <div
                key={idx}
                className={`style-option${activeVideoStep === idx ? ' active' : ''}`}
                onClick={() => setActiveVideoStep(idx)}
              >
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong className="body-sm">
                    第 {idx + 1} 步 · {st.t}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-text btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      askAbout(`请详细解释一下第 ${idx + 1} 步「${st.t}」为什么这样做？`, {
                        stepTitle: st.t,
                        stepDetail: st.d,
                      });
                    }}
                  >
                    ✦ 问这一步
                  </button>
                </div>
                <span className="body-sm muted">
                  <MathText text={st.d} />
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
