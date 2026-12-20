import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, parseExplainPage, type Mistake } from '../api';
import { useAskAi } from '../askAiContext';
import { AskAiSidebar } from '../components/AskAiSidebar';
import { ExplainVideoPlayer } from '../components/ExplainVideoPlayer';
import { MathText } from '../components/MathText';
import { STAGE_LABEL } from '../components/PipelinePanel';
import { isActiveJob, useAiJob } from '../useAiJob';
import '../styles/explain.css';

const TYPE_LABEL = {
  choice: '选择题',
  fill: '填空题',
  solve: '解答题',
} as const;

type Theme = 'light' | 'dark';

function initialTheme(): Theme {
  const saved = localStorage.getItem('steam_explain_theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function MistakeExplainPage() {
  const { id } = useParams();
  const mistakeId = Number(id);
  const [mistake, setMistake] = useState<Mistake | null>(null);
  const [err, setErr] = useState('');
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [stepIndex, setStepIndex] = useState(0);
  const [revealAll, setRevealAll] = useState(false);
  const { isOpen, toggle, setPageContext, askAbout } = useAskAi();
  const { job, error: jobErr, busy, start } = useAiJob(Number.isInteger(mistakeId) ? mistakeId : undefined, 'solve');

  useEffect(() => {
    if (!Number.isInteger(mistakeId)) return;
    api<{ item: Mistake }>(`/mistakes/${mistakeId}`).then(
      (r) => {
        setMistake(r.item);
        setPageContext({
          pageTitle: `互动讲解：${r.item.source || `错题 #${r.item.id}`}`,
          mistakeId: r.item.id,
          kpId: r.item.knowledge_points[0]?.id ?? null,
        });
      },
      (e) => setErr((e as Error).message),
    );
  }, [mistakeId, setPageContext]);

  const isStaleJob = Boolean(job?.is_stale);
  const pageData = useMemo(
    () => (job?.status === 'done' && !isStaleJob ? parseExplainPage(job.result) : null),
    [job, isStaleJob],
  );

  useEffect(() => {
    setStepIndex(0);
    setRevealAll(false);
  }, [job?.id]);

  useEffect(() => {
    if (pageData?.title) document.title = `${pageData.title} · 互动讲解`;
    return () => {
      document.title = 'steam学习助手 · 错题本';
    };
  }, [pageData?.title]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: Theme = prev === 'light' ? 'dark' : 'light';
      localStorage.setItem('steam_explain_theme', next);
      return next;
    });
  };

  const isLastStep = pageData ? stepIndex >= pageData.steps.length - 1 : false;

  return (
    <div className="ex-shell" data-theme={theme}>
      <header className="ex-topnav">
        <div className="ex-wrap">
          <Link to="/mistakes" className="ex-brand">
            steam学习助手 · 单题讲解
          </Link>
          <div className="ex-nav-right">
            <button
              type="button"
              className={`ask-ai-trigger${isOpen ? ' active' : ''}`}
              onClick={toggle}
            >
              ✦ 问问 AI
            </button>
            <Link to={`/mistakes/${mistakeId}`} className="ex-btn ex-btn-secondary">
              返回错题详情
            </Link>
            <button type="button" className="ex-btn ex-btn-secondary" onClick={toggleTheme} aria-label="切换浅色或深色模式">
              {theme === 'light' ? '深色' : '浅色'}
            </button>
          </div>
        </div>
      </header>

      {err ? (
        <main className="ex-main">
          <div className="ex-wrap">
            <div className="ex-player-card">
              <p>{err}</p>
              <Link to="/mistakes" className="ex-btn ex-btn-primary">
                返回错题本
              </Link>
            </div>
          </div>
        </main>
      ) : !pageData ? (
        <main className="ex-main">
          <div className="ex-wrap">
            <div className="ex-player-card" style={{ maxWidth: 720, margin: '0 auto', display: 'grid', gap: 16 }}>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, margin: 0, color: 'var(--ex-ink)' }}>
                {mistake?.source || `第 ${mistakeId} 题`} · 互动讲解网页
              </h1>
              {isActiveJob(job) && (
                <p style={{ margin: 0 }}>
                  {job?.status === 'pending'
                    ? '任务已排队，等待本地 worker 领取生成…'
                    : `正在生成互动讲解网页${job?.stage && STAGE_LABEL[job.stage] ? `（${STAGE_LABEL[job.stage]} ${job.progress}%）` : ''}，完成后会自动展示…`}
                </p>
              )}
              {job?.status === 'failed' && <div className="form-error">{job.error || '生成失败，请重试'}</div>}
              {jobErr && <div className="form-error">{jobErr}</div>}
              {isStaleJob && (
                <p style={{ margin: 0, color: 'var(--ex-muted)' }}>
                  题干已修改，历史讲解内容已过期（已归档）。请点击下方按钮按最新题干重新生成互动讲解网页。
                </p>
              )}
              {job?.status === 'done' && !isStaleJob && !pageData && (
                <>
                  <p style={{ margin: 0, color: 'var(--ex-muted)' }}>
                    这是一条旧版纯文字讲解记录，你可以点击下方按钮重新生成新版互动讲解网页。
                  </p>
                  <div className="ex-stem-box">
                    <MathText text={job.result} />
                  </div>
                </>
              )}
              {!isActiveJob(job) && (
                <div>
                  <button type="button" className="ex-btn ex-btn-primary" onClick={() => void start()} disabled={busy}>
                    {busy ? '正在创建任务…' : job ? '重新生成互动讲解网页' : '生成互动讲解网页'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </main>
      ) : (
        <>
          <section className="ex-hero">
            <div className="ex-wrap">
              <div className="ex-meta">
                <span className="ex-tag">{TYPE_LABEL[pageData.type]}</span>
                <span className={`ex-tag ${pageData.visual ? 'ex-tag-coral' : ''}`}>
                  {pageData.visual ? '2D 短片讲解' : '文字分步讲解'}
                </span>
                {pageData.topic && <span>考点：{pageData.topic}</span>}
                <span>共 {pageData.steps.length} 步</span>
                {pageData.isMock && <span className="ex-tag">本地模拟预览</span>}
              </div>
              <h1>{pageData.title}</h1>
              {pageData.summary && <p className="ex-lead">{pageData.summary}</p>}
            </div>
          </section>

          <main className="ex-main">
            <div className="ex-wrap">
              <div className="ex-player-card">
                <div className={`ex-grid${pageData.visual ? '' : ' textonly'}`}>
                  {pageData.visual && (
                    <ExplainVideoPlayer
                      visual={pageData.visual}
                      steps={pageData.steps}
                      activeStep={stepIndex}
                      onStepChange={setStepIndex}
                      themeKey={theme}
                    />
                  )}

                  <div className="ex-panel">
                    {pageData.textbook_ref && (
                      <div className="caption" style={{ color: '#1f6b5d', fontWeight: 600 }}>
                        教材依据：{pageData.textbook_ref}
                      </div>
                    )}
                    {pageData.diagnosis && (
                      <div className="ex-stem-box" style={{ borderLeft: '3px solid var(--primary)' }}>
                        <div className="ex-label">你的错解诊断（Dual-Loop）</div>
                        <MathText text={pageData.diagnosis} />
                      </div>
                    )}
                    {(pageData.stem || mistake?.stem) && (
                      <div className="ex-stem-box">
                        <div className="ex-label">原题题干</div>
                        <MathText text={pageData.stem || mistake?.stem || ''} />
                      </div>
                    )}

                    <div className="ex-steps">
                      {pageData.steps.map((s, idx) => {
                        const active = idx === stepIndex;
                        return (
                          <div
                            key={idx}
                            role="button"
                            tabIndex={0}
                            className={`ex-step${active ? ' active' : ''}`}
                            onClick={() => setStepIndex(idx)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') setStepIndex(idx);
                            }}
                          >
                            <div className="ex-step-head" style={{ justifyContent: 'space-between', width: '100%' }}>
                              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                                <span className="ex-step-num">{idx + 1}</span>
                                <span>{s.t}</span>
                              </div>
                              <button
                                type="button"
                                className="btn btn-text btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  askAbout(`我在第 ${idx + 1} 步「${s.t}」这里有点卡住了，能再通俗解释一下为什么吗？`, {
                                    stepTitle: s.t,
                                    stepDetail: s.d,
                                  });
                                }}
                              >
                                ✦ 问这一步
                              </button>
                            </div>
                            {active && (
                              <div className="ex-step-body">
                                <MathText text={s.d} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="ex-controls">
                      <button
                        type="button"
                        className="ex-btn ex-btn-secondary"
                        disabled={stepIndex <= 0}
                        onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                      >
                        上一步
                      </button>
                      <button
                        type="button"
                        className="ex-btn ex-btn-primary"
                        disabled={isLastStep}
                        onClick={() => setStepIndex((i) => Math.min(pageData.steps.length - 1, i + 1))}
                      >
                        {isLastStep ? '已是最后一步' : '下一步'}
                      </button>
                    </div>

                    {isLastStep || revealAll ? (
                      <div className="ex-answer-box">
                        <div className="ex-label">最终答案</div>
                        <MathText text={pageData.ans || mistake?.correct_answer || '请结合上方推导核对结论'} />
                      </div>
                    ) : (
                      <div className="ex-answer-hidden" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                        <span>答案会在最后一步出现，先跟着步骤自己推一遍。</span>
                        <button type="button" className="ex-btn ex-btn-secondary" onClick={() => setRevealAll(true)}>
                          直接看答案
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </main>

          <footer className="ex-footer">
            <div className="ex-wrap">
              <span>
                来源：{mistake?.source || pageData.title} · 解析与答案由 AI 自动生成，复习时请对照标准答案或请老师核对。
              </span>
              <button type="button" className="ex-btn ex-btn-secondary" onClick={() => void start()} disabled={busy}>
                {busy ? '正在重新生成…' : '重新生成讲解'}
              </button>
            </div>
          </footer>
        </>
      )}
      <AskAiSidebar />
    </div>
  );
}
