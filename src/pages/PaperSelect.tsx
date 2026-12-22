import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  candidateImageUrl,
  formatDate,
  PAPER_STATUS_LABEL,
  type PaperCandidate,
  type PaperDetail,
} from '../api';
import { MathText } from '../components/MathText';
import { computePollBackoffMs } from '../pollBackoff';

function stageText(stage: string, status: string | undefined): string {
  if (status === 'pending') return '等待本地 worker 领取切题任务…';
  const m = /^segment_page_(\d+)$/.exec(stage);
  if (m) return `正在分析并切分第 ${m[1]} 页的题目与小问…`;
  return '正在摆正页面并切分试题…';
}

export function PaperSelectPage() {
  const { id } = useParams();
  const paperId = Number(id);
  const navigate = useNavigate();

  const [detail, setDetail] = useState<PaperDetail | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [parentViewIds, setParentViewIds] = useState<Set<number>>(new Set());
  const [initializedSelection, setInitializedSelection] = useState(false);
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [pollErrors, setPollErrors] = useState(0);
  const [pollTick, setPollTick] = useState(0);
  const pollRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!Number.isInteger(paperId)) return;
    try {
      const data = await api<PaperDetail>(`/papers/${paperId}`);
      setDetail(data);
      setErr('');
      setPollErrors(0);
    } catch (e) {
      setErr((e as Error).message);
      setPollErrors((n) => n + 1);
    } finally {
      setPollTick((n) => n + 1);
    }
  }, [paperId]);

  useEffect(() => {
    setInitializedSelection(false);
    setSelected(new Set());
    setParentViewIds(new Set());
    setPollErrors(0);
    void load();
  }, [load]);

  // B27: 切题进行中自动轮询，遇到暂时性网络错误时有限指数退避，不永久卡死
  useEffect(() => {
    const st = detail?.paper.status;
    if (st !== 'uploaded' && st !== 'segmenting') return;
    const delay = computePollBackoffMs(1200, pollErrors);
    if (delay === null) return;
    pollRef.current = window.setTimeout(() => void load(), delay);
    return () => {
      if (pollRef.current) window.clearTimeout(pollRef.current);
    };
  }, [detail, pollErrors, pollTick, load]);

  // 切题完成首次加载时，自动预勾疑似错题；若整批仅切出 1 题且未标错，则自动预勾方便单题一键导入
  useEffect(() => {
    if (!detail || initializedSelection) return;
    if (detail.paper.status === 'awaiting_selection' || detail.paper.status === 'done') {
      const unimported = detail.candidates.filter((c) => !c.mistake_id);
      const suspected = unimported.filter((c) => c.suspected_wrong);
      const initial =
        suspected.length > 0
          ? suspected
          : unimported.length === 1
            ? unimported
            : [];
      setSelected(new Set(initial.map((c) => c.id)));
      setInitializedSelection(true);
    }
  }, [detail, initializedSelection]);

  const selectable = useMemo(
    () => (detail?.candidates ?? []).filter((c) => !c.mistake_id),
    [detail],
  );

  const groupedByPage = useMemo(() => {
    if (!detail) return [];
    const map = new Map<number, PaperCandidate[]>();
    for (const c of detail.candidates) {
      const arr = map.get(c.page_id) ?? [];
      arr.push(c);
      map.set(c.page_id, arr);
    }
    return detail.pages.map((p) => ({
      page: p,
      items: map.get(p.id) ?? [],
    }));
  }, [detail]);

  const toggle = (cid: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(cid)) next.delete(cid);
      else next.add(cid);
      return next;
    });
  };

  const toggleImageVariant = (cid: number) => {
    setParentViewIds((prev) => {
      const next = new Set(prev);
      if (next.has(cid)) next.delete(cid);
      else next.add(cid);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(selectable.map((c) => c.id)));
  const selectSuspected = () =>
    setSelected(new Set(selectable.filter((c) => c.suspected_wrong).map((c) => c.id)));
  const selectNone = () => setSelected(new Set());

  const handleImport = async () => {
    if (!detail || selected.size === 0) return;
    setSubmitting(true);
    setErr('');
    try {
      const res = await api<{
        mistake_ids: number[];
        failed_count?: number;
        results?: { candidate_id: number; label: string; status: string; mistake_id: number | null; error?: string }[];
      }>(`/papers/${detail.paper.id}/select`, {
        method: 'POST',
        json: { candidate_ids: [...selected] },
      });
      const failedItems = (res.results ?? []).filter((r) => r.status === 'failed');
      if (failedItems.length > 0 || (res.failed_count ?? 0) > 0) {
        const failedIds = new Set(failedItems.map((f) => f.candidate_id));
        setSelected(failedIds);
        await load();
        const reasonSummary = failedItems
          .map((f) => `${f.label || `候选题 #${f.candidate_id}`}（${f.error || '导入失败'}）`)
          .join('；');
        setErr(
          `成功导入 ${res.mistake_ids.length} 道，另有 ${failedItems.length} 道失败：${reasonSummary}。未完成项已保留勾选，可修复后单独重试。`,
        );
        setSubmitting(false);
        return;
      }
      if (selected.size === 1 && res.mistake_ids.length === 1 && failedItems.length === 0 && (res.failed_count ?? 0) === 0) {
        navigate(`/mistakes/${res.mistake_ids[0]}`);
        return;
      }
      navigate(`/mistakes?imported=${res.mistake_ids.length}`);
    } catch (e) {
      setErr((e as Error).message);
      setSubmitting(false);
    }
  };

  const handleRetry = async (nextSplit?: boolean) => {
    if (!detail) return;
    setRetrying(true);
    setErr('');
    try {
      await api(`/papers/${detail.paper.id}/retry`, {
        method: 'POST',
        json: typeof nextSplit === 'boolean' ? { split_subquestions: nextSplit } : {},
      });
      setSelected(new Set());
      setInitializedSelection(false);
      setParentViewIds(new Set());
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setRetrying(false);
    }
  };

  if (!detail) {
    return (
      <div className="container page">
        {err ? (
          <div className="empty-state">
            <h2 className="display-sm">{err}</h2>
            <p>
              <Link to="/capture">返回拍照录题</Link>
            </p>
          </div>
        ) : (
          <div className="loading">加载中…</div>
        )}
      </div>
    );
  }

  const { paper, job, candidates } = detail;
  const isWorking = paper.status === 'uploaded' || paper.status === 'segmenting';
  const progress = job?.progress && job.progress > 0 ? job.progress : job?.status === 'pending' ? 5 : 15;
  const isSplitOn = paper.split_subquestions !== false;
  const hasAnyImported = candidates.some((c) => Boolean(c.mistake_id));

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption">
            <Link to="/capture">拍照录题</Link> / 批次 #{paper.id} · {paper.page_count} 页 ·{' '}
            {isSplitOn ? '自动拆大题小问' : '按完整题目切分'} · {formatDate(paper.created_at)}
          </p>
          <h1 className="display-lg">{paper.title || `拍照录题 #${paper.id}`}</h1>
        </div>
        <span className="badge badge-outline">{PAPER_STATUS_LABEL[paper.status]}</span>
      </div>

      {err && (
        <div className="form-error row" style={{ marginBottom: 20, justifyContent: 'space-between', gap: 12 }}>
          <span>{err}</span>
          {isWorking && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setPollErrors(0);
                void load();
              }}
            >
              立即重试
            </button>
          )}
        </div>
      )}

      {isWorking && (
        <section className="card pipeline-panel stack" style={{ marginBottom: 24 }}>
          <div className="row">
            <h2 className="title-md">Agent 正在识别并切分题目</h2>
            <span className="spacer" />
            <span className="caption">{progress}%</span>
          </div>
          <div className="pipeline-bar">
            <div className="pipeline-bar-fill" style={{ width: `${progress}%` }} />
          </div>
          <p className="muted body-sm" style={{ margin: 0 }}>
            {stageText(job?.stage ?? '', job?.status)}（请确保本地 <code>npm run ai:worker</code> 已启动）
          </p>
        </section>
      )}

      {paper.status === 'failed' && (
        <section className="card stack" style={{ marginBottom: 24 }}>
          <h2 className="title-md">切题失败</h2>
          <div className="form-error">{job?.error || '切题任务失败，请检查 worker 日志后重试。'}</div>
          <div>
            <button type="button" className="btn btn-primary" disabled={retrying} onClick={() => void handleRetry()}>
              {retrying ? '正在重新创建任务…' : '重试切题'}
            </button>
          </div>
        </section>
      )}

      {(paper.status === 'awaiting_selection' || paper.status === 'done') && (
        <>
          <div className="card row paper-toolbar" style={{ marginBottom: 24 }}>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={selectSuspected}>
                仅选疑似错题
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={selectAll}>
                全选（{selectable.length}）
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={selectNone}>
                全不选
              </button>
              {!hasAnyImported && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={retrying || submitting}
                  onClick={() => void handleRetry(!isSplitOn)}
                  title="切换是否拆分大题中的多道小问，并重新识别切分"
                >
                  {retrying ? '重新切分中…' : isSplitOn ? '改按完整大题重切' : '改按小问拆开重切'}
                </button>
              )}
            </div>
            <span className="spacer" />
            <span className="body-sm muted">
              共切出 {candidates.length} 项，已勾选 <strong>{selected.size}</strong> 项
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting || retrying || selected.size === 0}
              onClick={() => void handleImport()}
            >
              {submitting
                ? '正在创建错题…'
                : selected.size === 1
                  ? '导入该错题并查看'
                  : `导入所选错题（${selected.size} 道）`}
            </button>
          </div>

          {candidates.length === 0 ? (
            <div className="empty-state">
              <h2 className="display-sm">没有切出候选题</h2>
              <p className="muted">可以点击下方按钮重试切题，或返回重新拍摄更清晰的照片。</p>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary" disabled={retrying} onClick={() => void handleRetry()}>
                  重试切题
                </button>
                <Link to="/capture" className="btn btn-secondary">
                  重新拍照上传
                </Link>
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 32 }}>
              {groupedByPage.map(({ page, items }) => (
                <section key={page.id} className="stack" style={{ gap: 14 }}>
                  <div className="row">
                    <h2 className="title-md">第 {page.page_no} 页</h2>
                    <span className="caption">
                      {items.length} 道候选题
                      {page.rotation ? ` · 已自动旋转 ${page.rotation}°` : ''}
                    </span>
                  </div>
                  <div className="paper-grid">
                    {items.map((c) => {
                      const isImported = Boolean(c.mistake_id);
                      const isChecked = selected.has(c.id);
                      const showingParent = parentViewIds.has(c.id);
                      const isSubQuestion = Boolean(c.sub_label);
                      return (
                        <div
                          key={c.id}
                          className={`candidate-card${isChecked ? ' selected' : ''}${isImported ? ' imported' : ''}`}
                          onClick={() => !isImported && toggle(c.id)}
                          role="checkbox"
                          aria-checked={isImported || isChecked}
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (!isImported && (e.key === ' ' || e.key === 'Enter')) {
                              e.preventDefault();
                              toggle(c.id);
                            }
                          }}
                        >
                          <div className="candidate-head row">
                            {isImported ? (
                              <Link
                                to={`/mistakes/${c.mistake_id}`}
                                className="badge badge-outline"
                                onClick={(e) => e.stopPropagation()}
                              >
                                已导入 → 查看
                              </Link>
                            ) : (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggle(c.id)}
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`选择 ${c.label}`}
                              />
                            )}
                            <strong className="title-sm">{c.label || `候选题 #${c.id}`}</strong>
                            <span className="spacer" />
                            {c.suspected_wrong && (
                              <span className="badge badge-coral" title={c.wrong_evidence || '疑似错题'}>
                                疑似错题
                              </span>
                            )}
                            {c.continues_next && <span className="badge badge-outline">跨页</span>}
                          </div>

                          {isSubQuestion && (
                            <div className="row" style={{ gap: 6 }}>
                              <span className="candidate-parent-tag">
                                {c.parent_label ? `大题 ${c.parent_label} · 小问 ${c.sub_label}` : `小问 ${c.sub_label}`}
                              </span>
                              <span className="caption">导入时自动补全公共题干</span>
                            </div>
                          )}

                          <div className="candidate-img">
                            <img
                              src={candidateImageUrl(paper.id, c.id, showingParent ? 'parent' : 'sub')}
                              alt={c.label}
                              loading="lazy"
                            />
                            {c.has_parent_image && (
                              <button
                                type="button"
                                className="candidate-img-toggle"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleImageVariant(c.id);
                                }}
                              >
                                {showingParent ? '看本小问' : '看完整大题'}
                              </button>
                            )}
                          </div>

                          {c.preview_stem && (
                            <div className="candidate-preview body-sm">
                              <MathText text={c.preview_stem} />
                            </div>
                          )}

                          {c.wrong_evidence && (
                            <p className="caption" style={{ margin: 0 }}>
                              依据：{c.wrong_evidence}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
