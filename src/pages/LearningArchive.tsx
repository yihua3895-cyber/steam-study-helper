import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  api,
  EXPLAIN_STYLE_DESC,
  EXPLAIN_STYLE_LABEL,
  formatDate,
  MASTERY_LABEL,
  TEXTBOOK_TYPE_LABEL,
  type AiJob,
  type ArchiveKpDetail,
  type ArchiveSummary,
  type ExplainStyle,
  type LearningPreferences,
  type MasteryState,
  type MemoryFact,
  type TextbookEntry,
} from '../api';
import { useAskAi } from '../askAiContext';
import { MathText } from '../components/MathText';
import '../styles/archive.css';

const STATE_ORDER: MasteryState[] = ['mastered', 'consolidating', 'learning', 'unlearned'];

const CONF_LABEL: Record<MemoryFact['confidence'], string> = {
  pinned: '重点置顶',
  recurring: '高频盲区',
  observing: '待观察',
};

export function MasteryBadge({ state }: { state: MasteryState }) {
  return <span className={`mastery-badge state-${state}`}>{MASTERY_LABEL[state]}</span>;
}

export function LearningArchivePage() {
  const navigate = useNavigate();
  const { setPageContext, askAbout } = useAskAi();

  const [data, setData] = useState<ArchiveSummary | null>(null);
  const [err, setErr] = useState('');
  const [filterState, setFilterState] = useState<'all' | MasteryState>('all');
  const [showAllRecs, setShowAllRecs] = useState(false);

  const [selectedKpId, setSelectedKpId] = useState<number | null>(null);
  const [kpDetail, setKpDetail] = useState<ArchiveKpDetail | null>(null);
  const [kpLoading, setKpLoading] = useState(false);

  const [prefs, setPrefs] = useState<LearningPreferences>({ explain_style: 'guided', daily_goal: 5 });
  const [prefSaving, setPrefSaving] = useState(false);
  const [prefMsg, setPrefMsg] = useState('');

  const [genBusyKey, setGenBusyKey] = useState<string | null>(null);
  const [genNotice, setGenNotice] = useState('');

  // 沪教版教材检索
  const [tbQuery, setTbQuery] = useState('');
  const [tbResults, setTbResults] = useState<TextbookEntry[] | null>(null);
  const [tbLoading, setTbLoading] = useState(false);

  // L2 可编辑记忆状态
  const [newFactText, setNewFactText] = useState('');
  const [factBusy, setFactBusy] = useState(false);
  const [showResolvedFacts, setShowResolvedFacts] = useState(false);
  const [consolidateNotice, setConsolidateNotice] = useState('');
  const [consolidateBusy, setConsolidateBusy] = useState(false);

  const loadArchive = useCallback(async () => {
    try {
      const res = await api<ArchiveSummary>('/archive');
      setData(res);
      setPrefs(res.preferences);
      setErr('');
      if (selectedKpId === null) {
        const firstActive =
          res.recommendations[0]?.kp_id ??
          res.chapters.flatMap((c) => c.items).find((k) => k.state !== 'unlearned')?.id ??
          res.chapters[0]?.items[0]?.id ??
          null;
        if (firstActive) setSelectedKpId(firstActive);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [selectedKpId]);

  useEffect(() => {
    void loadArchive();
  }, [loadArchive]);

  useEffect(() => {
    if (!selectedKpId) {
      setKpDetail(null);
      return;
    }
    let alive = true;
    setKpLoading(true);
    api<ArchiveKpDetail>(`/archive/kps/${selectedKpId}`)
      .then((res) => {
        if (alive) {
          setKpDetail(res);
          setPageContext({
            pageTitle: `学习档案 · ${res.knowledge_point.section_code || ''} ${res.knowledge_point.name}`.trim(),
            kpId: res.knowledge_point.id,
          });
        }
      })
      .catch(() => {
        if (alive) setKpDetail(null);
      })
      .finally(() => {
        if (alive) setKpLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedKpId, setPageContext]);

  const searchTb = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setTbResults(null);
      return;
    }
    setTbLoading(true);
    try {
      const r = await api<{ items: TextbookEntry[] }>(`/textbook?q=${encodeURIComponent(trimmed)}`);
      setTbResults(r.items);
    } catch {
      setTbResults([]);
    } finally {
      setTbLoading(false);
    }
  };

  const savePrefs = async (next: LearningPreferences) => {
    setPrefs(next);
    setPrefSaving(true);
    setPrefMsg('');
    try {
      const r = await api<{ preferences: LearningPreferences }>('/archive/preferences', {
        method: 'PUT',
        json: next,
      });
      setPrefs(r.preferences);
      setPrefMsg('偏好已保存，将作为教学协议自动作用于 AI 讲解与侧边答疑');
      void loadArchive();
    } catch (e) {
      setPrefMsg((e as Error).message);
    } finally {
      setPrefSaving(false);
    }
  };

  const addManualFact = async () => {
    const text = newFactText.trim();
    if (!text || factBusy) return;
    setFactBusy(true);
    try {
      await api('/archive/memory', {
        method: 'POST',
        json: { statement: text, category: 'habit', kp_id: selectedKpId },
      });
      setNewFactText('');
      await loadArchive();
    } finally {
      setFactBusy(false);
    }
  };

  const patchFact = async (factId: number, patch: { confidence?: string; status?: string }) => {
    setFactBusy(true);
    try {
      await api(`/archive/memory/${factId}`, { method: 'PATCH', json: patch });
      await loadArchive();
    } finally {
      setFactBusy(false);
    }
  };

  const deleteFact = async (factId: number) => {
    setFactBusy(true);
    try {
      await api(`/archive/memory/${factId}`, { method: 'DELETE' });
      await loadArchive();
    } finally {
      setFactBusy(false);
    }
  };

  const triggerConsolidate = async () => {
    if (consolidateBusy) return;
    setConsolidateBusy(true);
    setConsolidateNotice('已提交 AI 记忆整理任务（DeepSeek），正在提炼与去重你的易错习惯…');
    try {
      const created = await api<{ job: AiJob }>('/archive/memory/consolidate', { method: 'POST' });
      const jobId = created.job?.id;
      if (!jobId) throw new Error('未能创建整理任务');
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const polled = await api<{ job: AiJob }>(`/jobs/${jobId}`);
        if (polled.job.status === 'done') {
          await loadArchive();
          setConsolidateNotice('学习画像与易错习惯已更新完成！');
          return;
        }
        if (polled.job.status === 'failed') {
          throw new Error(polled.job.error || '记忆整理失败');
        }
      }
      setConsolidateNotice('任务仍在排队中（请确认本地 ai:worker 已运行），完成后刷新即可看到最新画像。');
    } catch (e) {
      setConsolidateNotice((e as Error).message);
    } finally {
      setConsolidateBusy(false);
    }
  };

  const generateAiVariant = async (
    kpId: number,
    tier: 'basic' | 'deep',
    variantKind: 'immediate' | 'followup' = 'immediate',
  ) => {
    const key = `${kpId}-${tier}`;
    setGenBusyKey(key);
    setGenNotice('已提交 AI 专属变式生成任务（含独立数学校验），正在等待本地 Worker 处理…');
    try {
      const created = await api<{ job: AiJob }>('/practice/generate', {
        method: 'POST',
        json: { kind: 'generate_variant', kp_id: kpId, tier, variant_kind: variantKind },
      });
      const jobId = created.job?.id;
      if (!jobId) throw new Error('未能创建生成任务');

      for (let i = 0; i < 35; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const polled = await api<{ job: AiJob }>(`/jobs/${jobId}`);
        if (polled.job.status === 'done') {
          setGenNotice('专属思路变式已生成！正在进入对话练习…');
          if (polled.job.variant_id) {
            navigate(`/practice/${polled.job.variant_id}`);
            return;
          }
          await loadArchive();
          setSelectedKpId(kpId);
          setGenNotice('专属思路变式已生成，请在右侧变式列表中开始练习');
          return;
        }
        if (polled.job.status === 'failed') {
          throw new Error(polled.job.error || 'AI 生成变式失败');
        }
      }
      setGenNotice('任务仍在排队中（请确认本地 ai:worker 已启动），生成完成后将出现在该知识点的变式列表里。');
    } catch (e) {
      setGenNotice((e as Error).message);
    } finally {
      setGenBusyKey(null);
    }
  };

  if (err && !data) {
    return (
      <div className="container page">
        <div className="card form-error">{err}</div>
      </div>
    );
  }
  if (!data) return <div className="loading">正在加载个人学习档案…</div>;

  const { overview } = data;
  const totalKps = Math.max(1, overview.total_kps);
  const visibleRecs = showAllRecs ? data.recommendations : data.recommendations.slice(0, overview.daily_goal);
  const maxCauseCount = Math.max(1, ...data.error_causes.map((c) => c.count));

  const allFacts = data.memory_facts ?? [];
  const visibleFacts = showResolvedFacts
    ? allFacts.filter((f) => f.status !== 'dismissed')
    : allFacts.filter((f) => f.status === 'active');

  const filteredChapters = data.chapters
    .map((ch) => ({
      ...ch,
      items: filterState === 'all' ? ch.items : ch.items.filter((it) => it.state === filterState),
    }))
    .filter((ch) => ch.items.length > 0);

  return (
    <div className="container page stack" style={{ gap: 28 }}>
      <div className="page-head">
        <div>
          <p className="caption-upper">SHANGHAI TEXTBOOK · PERSONAL LEARNING ARCHIVE</p>
          <h1 className="display-lg">个人学习档案</h1>
          <p className="muted">
            严格对齐沪教版《普通高中教科书·数学 必修第一册》，通过轻负担「讲思路」检验、教材知识库与可编辑易错习惯实现个性化提分。
          </p>
        </div>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <Link to="/practice" className="btn btn-secondary">
            全部讲思路变式
          </Link>
          <Link to="/capture" className="btn btn-primary">
            拍照录题
          </Link>
        </div>
      </div>

      {/* 顶部大盘概览 */}
      <div className="archive-hero">
        <section className="card-dark stack" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <p className="caption-upper" style={{ color: 'var(--on-dark-soft)', margin: 0 }}>
              沪教版·必修第一册 · {overview.total_kps} 个可检验小目标
            </p>
            <span className="body-sm" style={{ color: 'var(--text-amber)', fontWeight: 600 }}>
              已掌握 {overview.counts.mastered} / {overview.total_kps}
            </span>
          </div>

          <div className="mastery-bar" aria-label="知识点四态分布">
            {STATE_ORDER.map((s) => {
              const pct = (overview.counts[s] / totalKps) * 100;
              if (pct <= 0) return null;
              return <div key={s} className={`mastery-seg-${s}`} style={{ width: `${pct}%` }} title={`${MASTERY_LABEL[s]} ${overview.counts[s]}`} />;
            })}
          </div>

          <div className="stat-row" style={{ marginBottom: 0 }}>
            {STATE_ORDER.map((s) => (
              <div key={s} className="stat">
                <div className="n">{overview.counts[s]}</div>
                <div className="caption">{MASTERY_LABEL[s]}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="card stack" style={{ justifyContent: 'space-between' }}>
          <div className="stack" style={{ gap: 6 }}>
            <p className="caption-upper" style={{ margin: 0 }}>
              今日个性化目标
            </p>
            <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
              <span className="display-md" style={{ margin: 0 }}>
                {overview.today_attempts} / {overview.daily_goal}
              </span>
              <span className="muted body-sm">近 24 小时已完成思路检验</span>
            </div>
            <div className="cause-bar-track" style={{ marginTop: 4 }}>
              <div
                className="cause-bar-fill"
                style={{
                  width: `${Math.min(100, Math.round((overview.today_attempts / Math.max(1, overview.daily_goal)) * 100))}%`,
                  background: overview.today_attempts >= overview.daily_goal ? 'var(--success)' : 'var(--primary)',
                }}
              />
            </div>
          </div>

          <div className="grid-2" style={{ marginTop: 12 }}>
            <div>
              <div className="caption muted">累计错题</div>
              <div className="title-lg">{overview.total_mistakes} 题</div>
            </div>
            <div>
              <div className="caption muted">首轮独立通过率</div>
              <div className="title-lg">
                {overview.independent_rate === null ? '暂无记录' : `${overview.independent_rate}%`}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 沪教版教材即时速查栏 */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 className="title-md" style={{ margin: 0 }}>
              沪教版教材知识库速查
            </h2>
            <p className="caption muted" style={{ margin: '2px 0 0' }}>
              搜索《必修第一册》原定义、定理公式、教学范围约束（支持中文关键词，如：空集、反函数、分式、基本不等式、对数）
            </p>
          </div>
          <form
            className="row"
            style={{ gap: 8, flex: '1 1 300px', maxWidth: 440 }}
            onSubmit={(e) => {
              e.preventDefault();
              void searchTb(tbQuery);
            }}
          >
            <input
              className="input"
              placeholder="查沪教版定义 / 公式 / 小节…"
              value={tbQuery}
              onChange={(e) => setTbQuery(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={tbLoading}>
              {tbLoading ? '查询中…' : '查教材'}
            </button>
            {tbResults !== null && (
              <button
                type="button"
                className="btn btn-text btn-sm"
                onClick={() => {
                  setTbQuery('');
                  setTbResults(null);
                }}
              >
                清空
              </button>
            )}
          </form>
        </div>

        {tbResults !== null && (
          tbResults.length === 0 ? (
            <p className="muted body-sm" style={{ margin: 0 }}>
              没有找到包含「{tbQuery}」的教材条目，试试「空集」「韦达」「反函数」「对数」或点右上角「问问 AI」。
            </p>
          ) : (
            <div className="rec-grid">
              {tbResults.slice(0, 6).map((tb) => (
                <article key={tb.id} className="textbook-card">
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <span className="caption" style={{ color: 'var(--text-teal)', fontWeight: 600 }}>
                      {tb.section_code} {tb.section_name} · {TEXTBOOK_TYPE_LABEL[tb.entry_type]}
                    </span>
                    <span className="caption muted">{tb.page_ref}</span>
                  </div>
                  <strong className="body-sm">{tb.title}</strong>
                  <div className="body-sm">
                    <MathText text={tb.content} />
                  </div>
                  {tb.scope_guard && (
                    <div className="caption" style={{ color: 'var(--text-primary-accent)' }}>
                      范围约束：{tb.scope_guard}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )
        )}
      </section>

      {/* 今日个性化推荐 */}
      <section className="stack" style={{ gap: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 className="title-lg" style={{ margin: 0 }}>
              今日个性化学习推荐
            </h2>
            <p className="muted body-sm" style={{ margin: '4px 0 0' }}>
              按「到期隔日复测 &gt; 薄弱点讲思路 &gt; 待巩固强化」排序，只需向 AI 口述核心思路即可过关减负。
            </p>
          </div>
          {data.recommendations.length > overview.daily_goal && (
            <button type="button" className="btn btn-text" onClick={() => setShowAllRecs((v) => !v)}>
              {showAllRecs ? '只看今日目标' : `展开全部 ${data.recommendations.length} 项`}
            </button>
          )}
        </div>

        {genNotice && <div className="hint-box body-sm">{genNotice}</div>}

        {visibleRecs.length === 0 ? (
          <div className="card">
            <p className="muted" style={{ margin: 0 }}>
              目前没有待突破的薄弱点或到期复测任务。点击下方知识地图任一沪教版小目标即可开启讲思路练习。
            </p>
          </div>
        ) : (
          <div className="rec-grid">
            {visibleRecs.map((rec) => (
              <article key={rec.kp_id} className={`rec-card priority-${rec.priority_kind}`}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className="caption-upper" style={{ color: 'var(--text-primary-accent)', margin: 0 }}>
                    {rec.badge}
                  </span>
                  <MasteryBadge state={rec.state} />
                </div>

                <div>
                  <div className="caption muted">
                    {rec.chapter} {rec.section_code ? `· ${rec.section_code} ${rec.section_name || ''}` : ''}
                  </div>
                  <div className="title-sm" style={{ marginTop: 2 }}>
                    {rec.name}
                  </div>
                </div>

                <p className="body-sm muted" style={{ margin: 0 }}>
                  {rec.reason}
                </p>

                {rec.prereq_tip && (
                  <div className="hint-box caption">
                    前置建议：可先巩固{' '}
                    <button
                      type="button"
                      className="btn btn-text btn-sm"
                      style={{ padding: 0, textDecoration: 'underline' }}
                      onClick={() => setSelectedKpId(rec.prereq_tip!.kp_id)}
                    >
                      {rec.prereq_tip.section_code} {rec.prereq_tip.name}
                    </button>
                  </div>
                )}

                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <span className="tier-pill tier-basic">对话讲思路</span>
                  {rec.has_video && <span className="tier-pill tier-video">含互动视频</span>}
                  {rec.top_cause && <span className="tag">错因：{rec.top_cause}</span>}
                </div>

                <div className="row" style={{ marginTop: 'auto', paddingTop: 6, justifyContent: 'space-between' }}>
                  {rec.recommended_variant_id ? (
                    <Link to={`/practice/${rec.recommended_variant_id}`} className="btn btn-primary btn-sm">
                      {rec.priority_kind === 'due_retest' ? '隔日讲思路复测' : '去向 AI 讲思路'}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={genBusyKey !== null}
                      onClick={() =>
                        void generateAiVariant(
                          rec.kp_id,
                          'deep',
                          rec.priority_kind === 'due_retest' ? 'followup' : 'immediate',
                        )
                      }
                    >
                      {genBusyKey === `${rec.kp_id}-deep` ? 'AI 出题校验中…' : 'AI 生成专属思路变式'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-text btn-sm"
                    onClick={() => setSelectedKpId(rec.kp_id)}
                  >
                    教材与证据链
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* AI 记住的我的易错习惯（L2/L3 透明可编辑记忆） */}
      <section className="card stack" style={{ gap: 16 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <p className="caption-upper" style={{ margin: 0 }}>
              INSPECTABLE L2 / L3 MEMORY
            </p>
            <h2 className="title-lg" style={{ margin: '2px 0 0' }}>
              AI 记住的我的学习画像与易错习惯
            </h2>
            <p className="muted body-sm" style={{ margin: '4px 0 0' }}>
              每一条记忆都可溯源、可纠偏：点「重点提醒」会置顶注入后续讲解与追问，点「已改掉」后 AI 不再反复唠叨。
            </p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowResolvedFacts((v) => !v)}
            >
              {showResolvedFacts ? '只看当前活跃' : '包含已克服成就'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={consolidateBusy}
              onClick={() => void triggerConsolidate()}
            >
              {consolidateBusy ? '整理画像中…' : '一键整理更新画像'}
            </button>
          </div>
        </div>

        {consolidateNotice && <div className="hint-box body-sm">{consolidateNotice}</div>}

        {data.memory_synthesis?.summary_text && (
          <div className="hint-box stack" style={{ gap: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <strong className="body-sm">L3 综合学习画像</strong>
              {data.memory_synthesis.last_consolidated_at && (
                <span className="caption muted">更新于 {formatDate(data.memory_synthesis.last_consolidated_at)}</span>
              )}
            </div>
            <div className="body-sm">{data.memory_synthesis.summary_text}</div>
            {data.memory_synthesis.focus_points.length > 0 && (
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {data.memory_synthesis.focus_points.map((pt) => (
                  <span key={pt} className="tag">
                    焦点：{pt}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="rec-grid">
          {visibleFacts.map((fact) => (
            <article key={fact.id} className={`memory-card conf-${fact.confidence} status-${fact.status}`}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div className="row" style={{ gap: 6 }}>
                  <span className="tag">
                    {fact.status === 'resolved'
                      ? '✓ 已克服'
                      : fact.category === 'strength'
                        ? '优势项'
                        : CONF_LABEL[fact.confidence]}
                  </span>
                  {fact.section_code && <span className="caption muted">沪教版 {fact.section_code}</span>}
                </div>
                <span className="caption muted">
                  {fact.origin === 'manual' ? '我手动添加' : `出现 ${fact.seen_count} 次`}
                </span>
              </div>

              <div className="body-sm" style={{ color: 'var(--ink)', fontWeight: 500 }}>
                <MathText text={fact.statement} />
              </div>

              {fact.evidence.length > 0 && (
                <div className="row caption" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <span className="muted">证据：</span>
                  {fact.evidence.map((ev, idx) =>
                    ev.type === 'mistake' && ev.id ? (
                      <Link key={idx} to={`/mistakes/${ev.id}`} style={{ color: 'var(--primary)' }}>
                        {ev.label}
                      </Link>
                    ) : (
                      <span key={idx} className="muted">
                        {ev.label}
                      </span>
                    ),
                  )}
                </div>
              )}

              <div className="row" style={{ gap: 6, marginTop: 'auto', paddingTop: 4, flexWrap: 'wrap' }}>
                {fact.status === 'active' ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-text btn-sm"
                      disabled={factBusy}
                      onClick={() =>
                        void patchFact(fact.id, {
                          confidence: fact.confidence === 'pinned' ? 'recurring' : 'pinned',
                        })
                      }
                    >
                      {fact.confidence === 'pinned' ? '取消置顶' : '重点提醒我'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-text btn-sm"
                      disabled={factBusy}
                      onClick={() => void patchFact(fact.id, { status: 'resolved' })}
                    >
                      标为已改掉
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-text btn-sm"
                    disabled={factBusy}
                    onClick={() => void patchFact(fact.id, { status: 'active' })}
                  >
                    恢复提醒
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-text btn-sm"
                  style={{ color: 'var(--muted)' }}
                  disabled={factBusy}
                  onClick={() => void deleteFact(fact.id)}
                >
                  删除
                </button>
              </div>
            </article>
          ))}
        </div>

        <form
          className="row"
          style={{ gap: 10, paddingTop: 8, borderTop: '1px solid var(--hairline-soft)' }}
          onSubmit={(e) => {
            e.preventDefault();
            void addManualFact();
          }}
        >
          <input
            className="input"
            style={{ flex: 1 }}
            maxLength={200}
            placeholder="手动补充一条考场易错习惯让 AI 记住（例如：写反函数经常忘记标定义域）…"
            value={newFactText}
            onChange={(e) => setNewFactText(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={factBusy || !newFactText.trim()}>
            + 让 AI 记住
          </button>
        </form>
      </section>

      {/* 沪教版四态知识地图 + 右侧教材与证据抽屉 */}
      <section className="stack" style={{ gap: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 className="title-lg" style={{ margin: 0 }}>
              沪教版《必修第一册》四态知识地图
            </h2>
            <p className="muted body-sm" style={{ margin: '4px 0 0' }}>
              严格按上海教材 5 章 14 节编排；点击任意知识点，右侧查看教材定义、前置基础、状态证据链与讲思路变式。
            </p>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {(['all', 'learning', 'consolidating', 'mastered', 'unlearned'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`btn btn-sm ${filterState === s ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilterState(s)}
              >
                {s === 'all' ? '全部' : MASTERY_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        <div className="archive-split">
          <div className="stack" style={{ gap: 20 }}>
            {filteredChapters.map((ch) => (
              <div key={ch.chapter} className="stack" style={{ gap: 10 }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 className="title-sm" style={{ margin: 0 }}>
                    {ch.chapter}
                  </h3>
                  <span className="caption muted">{ch.items.length} 个小目标</span>
                </div>
                <div className="chapter-grid">
                  {ch.items.map((kp) => (
                    <button
                      key={kp.id}
                      type="button"
                      className={`kp-tile${selectedKpId === kp.id ? ' active' : ''}`}
                      onClick={() => setSelectedKpId(kp.id)}
                    >
                      <div className="row" style={{ justifyContent: 'space-between', width: '100%', gap: 8 }}>
                        <MasteryBadge state={kp.state} />
                        <span className="caption muted">{kp.section_code}</span>
                      </div>
                      <div className="body-sm" style={{ color: 'var(--ink)', fontWeight: 500 }}>
                        {kp.name}
                      </div>
                      <div className="row caption muted" style={{ gap: 10 }}>
                        <span>错题 {kp.mistake_count}</span>
                        <span>练习 {kp.attempt_count}</span>
                        <span>变式 {kp.variant_count}</span>
                        {kp.due_retest && (
                          <span style={{ color: 'var(--text-amber)', fontWeight: 600 }}>到期复测</span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* 右侧抽屉：教材依据 + 前置依赖 + 变式 + 证据链 */}
          <aside className="card kp-drawer stack" style={{ gap: 16 }}>
            {kpLoading && <div className="muted body-sm">加载知识点档案中…</div>}
            {!kpLoading && !kpDetail && (
              <div className="muted body-sm">点击左侧任意知识点查看沪教版教材依据、掌握度证据与变式题。</div>
            )}
            {!kpLoading && kpDetail && (
              <>
                <div className="stack" style={{ gap: 6 }}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="caption muted">
                      {kpDetail.knowledge_point.book || '沪教版·必修第一册'} · {kpDetail.knowledge_point.section_code}{' '}
                      {kpDetail.knowledge_point.section_name}
                    </span>
                    <MasteryBadge state={kpDetail.mastery.state} />
                  </div>
                  <h3 className="title-md" style={{ margin: 0 }}>
                    {kpDetail.knowledge_point.name}
                  </h3>
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-text btn-sm"
                      style={{ paddingLeft: 0 }}
                      onClick={() =>
                        askAbout(
                          `请用沪教版《必修第一册》${kpDetail.knowledge_point.section_code || ''} 节的讲法，给我通俗串讲一下「${kpDetail.knowledge_point.name}」最关键的易错点。`,
                          { kpId: kpDetail.knowledge_point.id },
                        )
                      }
                    >
                      ✦ 侧边问问 AI 串讲本节
                    </button>
                  </div>
                  {kpDetail.mastery.due_retest && (
                    <p className="body-sm" style={{ color: 'var(--text-amber)', margin: 0 }}>
                      距上次无引导独立通过已满 {kpDetail.mastery.hours_since_first} 小时，现在向 AI 讲清一道新变式即可升级「已掌握」！
                    </p>
                  )}
                </div>

                {/* 沪教版教材依据 */}
                {kpDetail.textbook_entries && kpDetail.textbook_entries.length > 0 && (
                  <div className="stack" style={{ gap: 8 }}>
                    <span className="caption-upper" style={{ margin: 0 }}>
                      沪教版教材依据
                    </span>
                    {kpDetail.textbook_entries.slice(0, 2).map((tb) => (
                      <div key={tb.id} className="textbook-card">
                        <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                          <strong className="body-sm">
                            [{TEXTBOOK_TYPE_LABEL[tb.entry_type]}] {tb.title}
                          </strong>
                          <span className="caption muted">{tb.page_ref}</span>
                        </div>
                        <div className="body-sm">
                          <MathText text={tb.content} />
                        </div>
                        {tb.scope_guard && (
                          <div className="caption" style={{ color: 'var(--primary-active)' }}>
                            范围约束：{tb.scope_guard}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* 前置知识点 */}
                {kpDetail.prerequisites && kpDetail.prerequisites.length > 0 && (
                  <div className="stack" style={{ gap: 6 }}>
                    <span className="caption-upper" style={{ margin: 0 }}>
                      前置基础知识点
                    </span>
                    {kpDetail.prerequisites.map((pre) => (
                      <button
                        key={pre.id}
                        type="button"
                        className="style-option"
                        onClick={() => setSelectedKpId(pre.id)}
                      >
                        <div className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
                          <strong className="body-sm">
                            {pre.section_code} {pre.name}
                          </strong>
                          <MasteryBadge state={pre.state} />
                        </div>
                        <span className="caption muted">{pre.note}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* 讲思路变式题 */}
                <div className="stack" style={{ gap: 10 }}>
                  <span className="caption-upper" style={{ margin: 0 }}>
                    讲思路变式题（{kpDetail.variants.length}）
                  </span>

                  {kpDetail.variants.length > 0 ? (
                    <div className="stack" style={{ gap: 8 }}>
                      {kpDetail.variants.map((v) => (
                        <div
                          key={v.id}
                          style={{
                            padding: '10px 12px',
                            border: '1px solid var(--hairline)',
                            borderRadius: 'var(--r-md)',
                            background: 'var(--canvas)',
                          }}
                        >
                          <div className="row" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                            <strong className="body-sm">{v.title}</strong>
                            <Link to={`/practice/${v.id}`} className="btn btn-primary btn-sm">
                              {v.last_attempt ? '再讲一遍' : '去讲思路'}
                            </Link>
                          </div>
                          <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                            <span className="tier-pill tier-basic">对话免算</span>
                            {v.has_video && <span className="tier-pill tier-video">含视频讲解</span>}
                            <span className="tag">{v.variant_kind === 'followup' ? '隔日变式' : '即时变式'}</span>
                            {v.origin === 'ai' && <span className="tag">AI 专属</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="muted body-sm" style={{ margin: 0 }}>
                      该小目标暂无预置变式，可一键让 AI 按沪教版范围生成专属思路题。
                    </p>
                  )}

                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={genBusyKey !== null}
                      onClick={() => void generateAiVariant(kpDetail.knowledge_point.id, 'basic')}
                    >
                      {genBusyKey === `${kpDetail.knowledge_point.id}-basic` ? '校验出题中…' : 'AI 出轻快思路变式'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={genBusyKey !== null}
                      onClick={() => void generateAiVariant(kpDetail.knowledge_point.id, 'deep', 'followup')}
                    >
                      {genBusyKey === `${kpDetail.knowledge_point.id}-deep` ? '校验出题中…' : 'AI 出深度变式（含视频）'}
                    </button>
                  </div>
                </div>

                {/* 状态变化证据链 */}
                <div className="stack" style={{ gap: 10 }}>
                  <span className="caption-upper" style={{ margin: 0 }}>
                    掌握度证据链（{kpDetail.events.length}）
                  </span>
                  {kpDetail.events.length === 0 ? (
                    <p className="muted body-sm" style={{ margin: 0 }}>
                      暂无练习或错题记录。完成一次讲思路变式或关联错题后，这里会记录每一次状态变化的依据。
                    </p>
                  ) : (
                    <ul className="timeline-list">
                      {kpDetail.events.map((ev) => (
                        <li key={ev.id} className="timeline-item">
                          <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                            <span className="caption" style={{ fontWeight: 600 }}>
                              {MASTERY_LABEL[ev.from_state]} → {MASTERY_LABEL[ev.to_state]}
                            </span>
                            <span className="caption muted">{formatDate(ev.created_at)}</span>
                          </div>
                          <div className="body-sm" style={{ marginTop: 2 }}>
                            {ev.reason}
                          </div>
                          <div className="row caption" style={{ gap: 10, marginTop: 4 }}>
                            {ev.mistake_id && (
                              <Link to={`/mistakes/${ev.mistake_id}`} style={{ color: 'var(--primary)' }}>
                                关联错题：{ev.mistake_source || `#${ev.mistake_id}`}
                              </Link>
                            )}
                            {ev.variant_id && (
                              <Link to={`/practice/${ev.variant_id}`} style={{ color: 'var(--primary)' }}>
                                变式题：{ev.variant_title || `#${ev.variant_id}`}
                              </Link>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      </section>

      {/* 错因分布 + 个性化教学风格协议 */}
      <div className="grid-2" style={{ gap: 24, alignItems: 'start' }}>
        <section className="card stack" style={{ gap: 16 }}>
          <div>
            <h2 className="title-lg" style={{ margin: 0 }}>
              高频错因统计
            </h2>
            <p className="muted body-sm" style={{ margin: '4px 0 0' }}>
              结合上方 L2 易错习惯卡片，帮助 AI 精准聚焦你最常踩的坑。
            </p>
          </div>
          {data.error_causes.length === 0 ? (
            <p className="muted body-sm" style={{ margin: 0 }}>
              录入错题并标注错因后，这里会生成你的错因分布统计。
            </p>
          ) : (
            <div className="stack" style={{ gap: 12 }}>
              {data.error_causes.map((c) => (
                <div key={c.cause} className="cause-bar-row">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="body-sm" style={{ fontWeight: 500 }}>
                      {c.cause}
                    </span>
                    <span className="caption muted">{c.count} 次</span>
                  </div>
                  <div className="cause-bar-track">
                    <div
                      className="cause-bar-fill"
                      style={{ width: `${Math.round((c.count / maxCauseCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card stack" style={{ gap: 16 }}>
          <div>
            <h2 className="title-lg" style={{ margin: 0 }}>
              AI 教学风格协议与目标
            </h2>
            <p className="muted body-sm" style={{ margin: '4px 0 0' }}>
              真正控制 AI 的推导步幅、铺垫深度与「问问 AI」回答风格。
            </p>
          </div>

          <div className="stack" style={{ gap: 8 }}>
            {(['foundation', 'guided', 'concise'] as ExplainStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                className={`style-option${prefs.explain_style === style ? ' active' : ''}`}
                disabled={prefSaving}
                onClick={() => void savePrefs({ ...prefs, explain_style: style })}
              >
                <strong className="body-sm">{EXPLAIN_STYLE_LABEL[style]}</strong>
                <span className="caption muted">{EXPLAIN_STYLE_DESC[style]}</span>
              </button>
            ))}
          </div>

          <div className="field">
            <label htmlFor="daily-goal">每日推荐练习目标：{prefs.daily_goal} 题</label>
            <div className="row" style={{ gap: 12, alignItems: 'center' }}>
              <input
                id="daily-goal"
                type="range"
                min={1}
                max={15}
                value={prefs.daily_goal}
                style={{ flex: 1 }}
                onChange={(e) => setPrefs({ ...prefs, daily_goal: Number(e.target.value) })}
                onMouseUp={() => void savePrefs(prefs)}
                onTouchEnd={() => void savePrefs(prefs)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={prefSaving}
                onClick={() => void savePrefs(prefs)}
              >
                {prefSaving ? '保存中…' : '保存'}
              </button>
            </div>
          </div>

          {prefMsg && <div className="form-ok body-sm">{prefMsg}</div>}
        </section>
      </div>
    </div>
  );
}
