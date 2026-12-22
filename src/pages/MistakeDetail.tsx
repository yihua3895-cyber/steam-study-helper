import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  formatDate,
  imageUrl,
  STATUS_LABEL,
  type AiJobStatus,
  type Mistake,
  type Status,
} from '../api';
import { MathText } from '../components/MathText';
import { PipelinePanel } from '../components/PipelinePanel';
import { useAskAi } from '../askAiContext';
import { isActiveJob, useAiJob } from '../useAiJob';
import { StatusBadge } from './MistakeList';

const JOB_LABEL: Record<AiJobStatus, string> = {
  pending: '等待 worker',
  processing: '正在处理',
  done: '已完成',
  failed: '处理失败',
};

function Block({ label, text, empty = '未填写' }: { label: string; text: string; empty?: string }) {
  return (
    <div>
      <div className="caption section-label">{label}</div>
      {text ? <MathText text={text} /> : <span className="muted body-sm">{empty}</span>}
    </div>
  );
}

export function MistakeDetailPage() {
  const { id } = useParams();
  const mistakeId = Number(id);
  const navigate = useNavigate();
  const { setPageContext } = useAskAi();

  const [m, setM] = useState<Mistake | null>(null);
  const [err, setErr] = useState('');
  const [showAnswer, setShowAnswer] = useState(false);
  const [reviewStem, setReviewStem] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const transcribe = useAiJob(Number.isInteger(mistakeId) ? mistakeId : undefined, 'transcribe');
  const solve = useAiJob(Number.isInteger(mistakeId) ? mistakeId : undefined, 'solve');
  const wasTranscribeActive = useRef(false);
  const wasSolveActive = useRef(false);

  const loadMistake = useCallback(async () => {
    if (!Number.isInteger(mistakeId)) return;
    try {
      const r = await api<{ item: Mistake }>(`/mistakes/${mistakeId}`);
      setM(r.item);
      setReviewStem(r.item.stem);
      setPageContext({
        pageTitle: r.item.source || `错题 #${r.item.id}`,
        mistakeId: r.item.id,
        kpId: r.item.knowledge_points[0]?.id ?? null,
      });
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [mistakeId]);

  useEffect(() => {
    void loadMistake();
  }, [loadMistake]);

  // 任务从进行中转为结束时，重新拉取错题以拿到 Agent 写回的字段和最新状态
  useEffect(() => {
    if (isActiveJob(transcribe.job)) {
      wasTranscribeActive.current = true;
    } else if (transcribe.job && wasTranscribeActive.current) {
      wasTranscribeActive.current = false;
      void loadMistake();
    }
  }, [transcribe.job, loadMistake]);

  useEffect(() => {
    if (isActiveJob(solve.job)) {
      wasSolveActive.current = true;
    } else if (solve.job && wasSolveActive.current) {
      wasSolveActive.current = false;
      void loadMistake();
    }
  }, [solve.job, loadMistake]);

  const confirmAndSolve = async (stemText: string) => {
    if (!m) return;
    const trimmed = stemText.trim();
    if (!trimmed) {
      setErr('请先填写或核对题干');
      return;
    }
    setActionBusy(true);
    setErr('');
    try {
      const r = await api<{ item: Mistake }>(`/mistakes/${m.id}/confirm`, {
        method: 'POST',
        json: { stem: trimmed },
      });
      setM(r.item);
      setReviewStem(r.item.stem);
      await solve.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  };

  const triggerTranscribe = async () => {
    if (!m) return;
    setActionBusy(true);
    setErr('');
    try {
      await transcribe.start(m.id);
      await loadMistake();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  };

  const handOverToAgent = async () => {
    if (!m) return;
    if (m.image_ids.length > 0) {
      await triggerTranscribe();
    } else if (m.stem.trim()) {
      await confirmAndSolve(m.stem);
    } else {
      setErr('请先在编辑页上传照片或填写题干');
    }
  };

  const retryFailed = async () => {
    if (!m) return;
    if (m.ai_meta.last_failed_kind === 'transcribe') {
      await triggerTranscribe();
    } else {
      await confirmAndSolve(m.stem);
    }
  };

  const setStatus = async (status: Status) => {
    try {
      const r = await api<{ item: Mistake }>(`/mistakes/${id}`, { method: 'PUT', json: { status } });
      setM(r.item);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const remove = async () => {
    if (!confirm('删除后无法恢复，确定删除这道错题和它的图片吗？')) return;
    try {
      await api(`/mistakes/${id}`, { method: 'DELETE' });
      navigate('/mistakes');
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (!m) {
    return (
      <div className="container page">
        {err ? (
          <div className="empty-state">
            <h2 className="display-sm">{err}</h2>
            <p>
              <Link to="/mistakes">返回错题本</Link>
            </p>
          </div>
        ) : (
          <div className="loading">加载中…</div>
        )}
      </div>
    );
  }

  const uncertain = m.ai_meta.transcribe?.uncertain ?? [];
  const isMultiQuestion = Boolean(m.ai_meta.transcribe?.is_multi_question);
  const conflict = m.ai_meta.solve?.answer_conflict;
  const checks = m.ai_meta.solve?.checks ?? [];
  const warnings = m.ai_meta.solve?.warnings ?? [];
  const lastFailedKind = m.ai_meta.last_failed_kind;
  const failedError =
    (lastFailedKind === 'transcribe' ? transcribe.job?.error : solve.job?.error) ||
    solve.job?.error ||
    transcribe.job?.error ||
    '处理失败，请检查本地 worker 日志后重试。';

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption">
            <Link to="/mistakes">错题本</Link> / 第 {m.id} 题 · {formatDate(m.created_at)}
          </p>
          <h1 className="display-lg">{m.source || `错题 #${m.id}`}</h1>
        </div>
        <div className="row">
          <Link to={`/mistakes/${m.id}/edit`} className="btn btn-secondary">
            编辑
          </Link>
          <button className="btn btn-danger" onClick={remove}>
            删除
          </button>
        </div>
      </div>

      {err && (
        <div className="form-error" style={{ marginBottom: 24 }}>
          {err}
        </div>
      )}

      {(m.pipeline_state === 'transcribing' || m.pipeline_state === 'solving') && (
        <div style={{ marginBottom: 24 }}>
          <PipelinePanel
            pipelineState={m.pipeline_state}
            job={m.pipeline_state === 'transcribing' ? transcribe.job : solve.job}
          />
        </div>
      )}

      <div className="detail-grid">
        <section className="card-dark">
          <div className="row" style={{ marginBottom: 16 }}>
            <h2 className="title-md">题目照片</h2>
            <span className="spacer" />
            <span className="caption">{m.image_ids.length} 张</span>
          </div>
          {m.image_ids.length > 0 ? (
            <div className="gallery">
              {m.image_ids.map((imgId) => (
                <a key={imgId} href={imageUrl(imgId)} target="_blank" rel="noreferrer">
                  <img src={imageUrl(imgId)} alt="错题照片" />
                </a>
              ))}
            </div>
          ) : (
            <p className="muted body-sm">没有上传照片。</p>
          )}
        </section>

        <div className="stack" style={{ gap: 24 }}>
          {m.pipeline_state === 'needs_review' && (
            <section className="card stack">
              <div className="row">
                <h2 className="title-lg">核对识别出的题干</h2>
                <span className="spacer" />
                <span className="badge badge-coral">待核对</span>
              </div>
              {isMultiQuestion && (
                <div className="banner-warn">
                  照片里好像有多道题，建议改用 <Link to="/capture">拍照录题</Link> 一次性切分并拆小问。当前请确认下方只保留你想整理的那一道题。
                </div>
              )}
              {uncertain.length > 0 && (
                <div className="banner-warn">
                  <div className="title-sm" style={{ marginBottom: 6 }}>
                    以下位置请重点对照原图核对：
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {uncertain.map((u, idx) => (
                      <li key={idx} className="body-sm">
                        {u}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="field">
                <label htmlFor="review-stem">题干（可直接修改，公式用 $…$）</label>
                <textarea
                  id="review-stem"
                  className="textarea"
                  rows={5}
                  value={reviewStem}
                  onChange={(e) => setReviewStem(e.target.value)}
                />
                <div className="math-preview">{reviewStem && <MathText text={reviewStem} />}</div>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={actionBusy || !reviewStem.trim()}
                  onClick={() => void confirmAndSolve(reviewStem)}
                >
                  {actionBusy ? '正在提交…' : '确认题干，开始解题'}
                </button>
                {m.image_ids.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={actionBusy}
                    onClick={() => void triggerTranscribe()}
                  >
                    重新识别照片
                  </button>
                )}
              </div>
            </section>
          )}

          {m.pipeline_state === 'failed' && (
            <section className="card stack">
              <div className="row">
                <h2 className="title-md">Agent 处理失败</h2>
                <span className="spacer" />
                <span className="badge badge-state-failed">失败</span>
              </div>
              <div className="form-error">{failedError}</div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={actionBusy}
                  onClick={() => void retryFailed()}
                >
                  {actionBusy
                    ? '正在重试…'
                    : lastFailedKind === 'transcribe'
                      ? '重试识别照片'
                      : '重试解题与讲解'}
                </button>
                {m.stem.trim() && lastFailedKind !== 'transcribe' && (
                  <Link to={`/mistakes/${m.id}/edit`} className="btn btn-secondary">
                    修改题干
                  </Link>
                )}
              </div>
            </section>
          )}

          <section className="card stack">
            <div className="row">
              <StatusBadge status={m.status} />
              {m.error_causes.map((c) => (
                <span key={c} className="badge">
                  {c}
                </span>
              ))}
              {m.pipeline_state === 'manual' && (
                <>
                  <span className="spacer" />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actionBusy}
                    onClick={() => void handOverToAgent()}
                  >
                    {actionBusy ? '正在启动…' : '交给 Agent 重新整理'}
                  </button>
                </>
              )}
            </div>
            {m.pipeline_state !== 'needs_review' && (
              <Block
                label="题干"
                text={m.stem}
                empty={m.pipeline_state === 'transcribing' ? '正在识别照片中的题干…' : '未填写'}
              />
            )}
            {m.my_answer && <Block label="我的答案" text={m.my_answer} />}
            {m.error_note && <Block label="卡在哪一步" text={m.error_note} />}
            {m.knowledge_points.length > 0 && (
              <div>
                <div className="caption section-label">知识点</div>
                <div className="stack" style={{ gap: 6 }}>
                  {m.knowledge_points.map((k) => (
                    <span key={k.id} className="body-sm">
                      <span className="badge badge-outline" style={{ marginRight: 8 }}>
                        {k.chapter}
                      </span>
                      {k.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {m.pipeline_state === 'ready' && conflict && (
            showAnswer ? (
              <section className="card stack banner-warn">
                <h2 className="title-md" style={{ margin: 0 }}>
                  答案存疑：卷面答案与 Agent 验算不一致
                </h2>
                <p className="body-sm" style={{ margin: 0 }}>
                  {conflict.note}
                </p>
                <div className="grid-2">
                  <div>
                    <div className="caption">卷面参考答案</div>
                    <MathText text={conflict.printed} />
                  </div>
                  <div>
                    <div className="caption">Agent 验算结果</div>
                    <MathText text={conflict.agent} />
                  </div>
                </div>
              </section>
            ) : (
              <section className="card stack banner-warn">
                <h2 className="title-md" style={{ margin: 0 }}>
                  答案存疑提示
                </h2>
                <p className="body-sm" style={{ margin: 0 }}>
                  卷面参考答案与 Agent 验算结果存在差异，当前已遮住具体内容；点击下方「显示答案」后可展开对比核对。
                </p>
              </section>
            )
          )}

          {(m.pipeline_state === 'ready' || m.pipeline_state === 'manual') &&
            (showAnswer ? (
              <section className="card-cream stack">
                <div className="row">
                  <h2 className="title-lg">答案与订正</h2>
                  {m.pipeline_state === 'ready' && <span className="badge badge-coral">AI 生成</span>}
                  <span className="spacer" />
                  <button className="btn btn-secondary btn-sm" onClick={() => setShowAnswer(false)}>
                    遮住答案
                  </button>
                </div>
                <Block label="正确答案" text={m.correct_answer} />
                <Block label="订正过程" text={m.correction} empty="还没有订正过程" />
                {m.ai_meta?.solve?.verification_status === 'verified' && (
                  <p className="caption" style={{ margin: 0, color: 'var(--text-teal)', fontWeight: 600 }}>
                    ✓ 已通过数学计算工具实测验算
                  </p>
                )}
                {m.ai_meta?.solve?.verification_status === 'unverified' && (
                  <p className="caption" style={{ margin: 0, color: 'var(--text-amber)', fontWeight: 600 }}>
                    未调用数学工具验算（模型自述，请人工复核）
                  </p>
                )}
                {m.ai_meta?.solve?.verification_status === 'needs_review' && (
                  <p className="caption" style={{ margin: 0, color: 'var(--text-error)', fontWeight: 600 }}>
                    部分数学工具验算未通过或异常，请人工复核
                  </p>
                )}
                {checks.length > 0 && (
                  <details className="details-box" style={{ marginTop: 8 }}>
                    <summary className="caption" style={{ cursor: 'pointer' }}>
                      查看验算记录（{checks.length} 条）
                    </summary>
                    <ul className="stack" style={{ gap: 6, margin: '10px 0 0', paddingLeft: 18 }}>
                      {checks.map((c, idx) => {
                        const isToolVerified =
                          c.source === 'tool'
                            ? c.ok
                            : c.source === 'model'
                              ? false
                              : c.ok && m.ai_meta?.solve?.verification_status !== 'unverified';
                        const mark = isToolVerified ? '✓' : c.source === 'model' ? '?' : '!';
                        const tag = c.source === 'tool' ? '[工具实测]' : c.source === 'model' ? '[模型自述·未验算]' : '';
                        return (
                          <li key={idx} className="body-sm">
                            <strong>{mark}</strong> {tag ? `${tag} ` : ''}
                            {c.claim}：{c.result}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
                {warnings.length > 0 && (
                  <p className="hint" style={{ margin: 0 }}>
                    提示：{warnings.join('；')}
                  </p>
                )}
              </section>
            ) : (
              <section className="answer-cover">
                <h2 className="display-sm">先自己重做一遍</h2>
                <p className="muted">答案和订正过程已遮住，做完再看。</p>
                <button className="btn btn-primary" onClick={() => setShowAnswer(true)}>
                  显示答案
                </button>
              </section>
            ))}

          {(m.pipeline_state === 'ready' || m.pipeline_state === 'manual') && (
            <section className="card stack">
              <div className="row">
                <h2 className="title-md">AI 互动讲解网页</h2>
                <span className="spacer" />
                {solve.job && <span className="badge badge-outline">{JOB_LABEL[solve.job.status]}</span>}
              </div>
              <p className="muted body-sm">
                按单题生成独立的互动讲解网页（支持分步展开、2D 短片演示，答案默认在最后一步才出现）。
              </p>
              {solve.error && <div className="form-error">{solve.error}</div>}
              {solve.job?.is_stale && (
                <p className="hint" style={{ margin: 0 }}>
                  题干已修改，原互动讲解已过期，请点击下方按钮重新生成。
                </p>
              )}
              {solve.job?.status === 'done' && !solve.job?.is_stale ? (
                <div className="row">
                  <Link to={`/mistakes/${m.id}/explain`} className="btn btn-primary">
                    打开讲解网页
                  </Link>
                  <a
                    href={`/mistakes/${m.id}/explain`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                  >
                    新标签页打开 ↗
                  </a>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void confirmAndSolve(m.stem)}
                    disabled={actionBusy || !m.stem.trim()}
                  >
                    {actionBusy ? '正在创建任务…' : '重新生成'}
                  </button>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void confirmAndSolve(m.stem)}
                    disabled={actionBusy || !m.stem.trim()}
                  >
                    {actionBusy ? '正在创建任务…' : '生成互动讲解网页'}
                  </button>
                </div>
              )}
            </section>
          )}

          <section className="card stack">
            <h2 className="title-md">这道题现在的状态</h2>
            <div className="tabs">
              {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                <button key={s} className={`tab${m.status === s ? ' active' : ''}`} onClick={() => setStatus(s)}>
                  <span className={`dot dot-${s}`} style={{ marginRight: 6 }} />
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            <div className="row" style={{ paddingTop: 8, borderTop: '1px solid var(--hairline)', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span className="body-sm muted">
                {m.knowledge_points.length > 0
                  ? '已同步至个人学习档案，可通过 2/3 步变式练习巩固并升级掌握度。'
                  : '给错题关联知识点（或运行 AI 解题自动归类）后，将自动进入个人学习档案。'}
              </span>
              <Link to="/archive" className="btn btn-secondary btn-sm">
                前往学习档案专练 →
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
