import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  api,
  formatDate,
  imageUrl,
  PIPELINE_STATE_LABEL,
  STATUS_LABEL,
  type KnowledgePoint,
  type Mistake,
  type PipelineState,
  type Status,
} from '../api';
import { MathText } from '../components/MathText';

const TABS: { key: '' | Status; label: string }[] = [
  { key: '', label: '全部' },
  { key: 'todo', label: STATUS_LABEL.todo },
  { key: 'review', label: STATUS_LABEL.review },
  { key: 'corrected', label: STATUS_LABEL.corrected },
];

const SHOW_PIPELINE_BADGE: ReadonlySet<PipelineState> = new Set(['transcribing', 'needs_review', 'solving', 'failed']);

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className="badge badge-outline">
      <span className={`dot dot-${status}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function MistakeListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialState = searchParams.get('state') === 'needs_review' ? 'needs_review' : '';
  const importedCount = Number(searchParams.get('imported') || 0);

  const [status, setStatus] = useState<'' | Status>('');
  const [stateFilter, setStateFilter] = useState<'' | 'needs_review'>(initialState);
  const [kp, setKp] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [kps, setKps] = useState<KnowledgePoint[]>([]);
  const [items, setItems] = useState<Mistake[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api<{ items: KnowledgePoint[] }>('/knowledge-points').then((r) => setKps(r.items), () => undefined);
  }, []);

  // 搜索框输入停顿 300ms 再查
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const fetchList = useCallback(async () => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (stateFilter) params.set('state', stateFilter);
    if (kp) params.set('kp', kp);
    if (query) params.set('q', query);
    try {
      const r = await api<{ items: Mistake[] }>(`/mistakes?${params}`);
      setItems(r.items);
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [status, stateFilter, kp, query]);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  // 列表里有正在识别或解题的题目时，每 2.5 秒自动刷新状态
  useEffect(() => {
    const hasActive = (items ?? []).some(
      (m) => m.pipeline_state === 'transcribing' || m.pipeline_state === 'solving',
    );
    if (!hasActive) return;
    const t = window.setTimeout(() => void fetchList(), 2500);
    return () => window.clearTimeout(t);
  }, [items, fetchList]);

  const filtered = Boolean(status || stateFilter || kp || query);

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1 className="display-lg">错题本</h1>
          <p className="muted">{items ? `共 ${items.length} 道${filtered ? '符合条件的' : ''}错题` : '正在加载…'}</p>
        </div>
        <div className="row">
          <Link to="/papers/new" className="btn btn-secondary">
            传整张试卷
          </Link>
          <Link to="/mistakes/new" className="btn btn-primary">
            拍单题
          </Link>
        </div>
      </div>

      {importedCount > 0 && (
        <div className="banner-info row" style={{ marginBottom: 20 }}>
          <span>
            已从整卷导入 <strong>{importedCount}</strong> 道错题，Agent 正在后台识别题干。识别完成后可点「待核对」逐题确认。
          </span>
          <span className="spacer" />
          <button
            type="button"
            className="btn btn-text btn-sm"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              next.delete('imported');
              setSearchParams(next, { replace: true });
            }}
          >
            知道了
          </button>
        </div>
      )}

      <div className="toolbar">
        <div className="tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              className={`tab${!stateFilter && status === t.key ? ' active' : ''}`}
              onClick={() => {
                setStateFilter('');
                setStatus(t.key);
              }}
            >
              {t.label}
            </button>
          ))}
          <button
            className={`tab${stateFilter === 'needs_review' ? ' active' : ''}`}
            onClick={() => {
              setStatus('');
              setStateFilter((prev) => (prev === 'needs_review' ? '' : 'needs_review'));
            }}
          >
            待核对
          </button>
        </div>
        <div className="filters">
          <select className="select" value={kp} onChange={(e) => setKp(e.target.value)} aria-label="按知识点筛选">
            <option value="">全部知识点</option>
            {kps.map((k) => (
              <option key={k.id} value={k.id}>
                {k.chapter} · {k.name}
              </option>
            ))}
          </select>
          <input className="input" placeholder="搜索来源、题干、错因说明" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {err && <div className="form-error">{err}</div>}

      {items && items.length === 0 && (
        <div className="empty-state">
          <h2 className="display-sm">{filtered ? '没有符合条件的错题' : '错题本还是空的'}</h2>
          <p className="muted">{filtered ? '换个筛选条件试试。' : '把最近做错的一道题或整张试卷拍下来，从这里开始。'}</p>
          {!filtered && (
            <div className="row" style={{ justifyContent: 'center' }}>
              <Link to="/mistakes/new" className="btn btn-primary">
                拍第一道错题
              </Link>
              <Link to="/papers/new" className="btn btn-secondary">
                传整张试卷
              </Link>
            </div>
          )}
        </div>
      )}

      {items && items.length > 0 && (
        <div className="mistake-grid">
          {items.map((m) => (
            <Link key={m.id} to={`/mistakes/${m.id}`} className="mistake-card">
              {m.image_ids.length > 0 ? (
                <div className="mistake-thumb">
                  <img src={imageUrl(m.image_ids[0])} alt="" loading="lazy" />
                </div>
              ) : (
                <div className="mistake-thumb empty">错</div>
              )}
              <div className="mistake-body">
                <div className="row">
                  <StatusBadge status={m.status} />
                  {SHOW_PIPELINE_BADGE.has(m.pipeline_state) && (
                    <span className={`badge badge-state-${m.pipeline_state}`}>
                      {PIPELINE_STATE_LABEL[m.pipeline_state]}
                    </span>
                  )}
                  <span className="spacer" />
                  <span className="caption">{formatDate(m.created_at)}</span>
                </div>
                <h3 className="title-md">{m.source || `错题 #${m.id}`}</h3>
                {m.stem && <MathText text={m.stem} className="clamp-3 body-sm" />}
                <div className="row" style={{ marginTop: 'auto' }}>
                  {m.error_causes.map((c) => (
                    <span key={c} className="badge">
                      {c}
                    </span>
                  ))}
                  {m.knowledge_points.slice(0, 2).map((k) => (
                    <span key={k.id} className="badge badge-outline">
                      {k.chapter}
                    </span>
                  ))}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
