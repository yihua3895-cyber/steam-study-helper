import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDate, imageUrl, STATUS_LABEL, type KnowledgePoint, type Mistake, type Status } from '../api';
import { MathText } from '../components/MathText';

const TABS: { key: '' | Status; label: string }[] = [
  { key: '', label: '全部' },
  { key: 'todo', label: STATUS_LABEL.todo },
  { key: 'review', label: STATUS_LABEL.review },
  { key: 'corrected', label: STATUS_LABEL.corrected },
];

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className="badge badge-outline">
      <span className={`dot dot-${status}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function MistakeListPage() {
  const [status, setStatus] = useState<'' | Status>('');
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

  useEffect(() => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (kp) params.set('kp', kp);
    if (query) params.set('q', query);
    let cancelled = false;
    api<{ items: Mistake[] }>(`/mistakes?${params}`).then(
      (r) => !cancelled && (setItems(r.items), setErr('')),
      (e) => !cancelled && setErr((e as Error).message),
    );
    return () => {
      cancelled = true;
    };
  }, [status, kp, query]);

  const filtered = Boolean(status || kp || query);

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1 className="display-lg">错题本</h1>
          <p className="muted">{items ? `共 ${items.length} 道${filtered ? '符合条件的' : ''}错题` : '正在加载…'}</p>
        </div>
        <Link to="/mistakes/new" className="btn btn-primary">
          上传错题
        </Link>
      </div>

      <div className="toolbar">
        <div className="tabs">
          {TABS.map((t) => (
            <button key={t.key} className={`tab${status === t.key ? ' active' : ''}`} onClick={() => setStatus(t.key)}>
              {t.label}
            </button>
          ))}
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
          <p className="muted">{filtered ? '换个筛选条件试试。' : '把最近做错的一道题拍下来，从这里开始。'}</p>
          {!filtered && (
            <Link to="/mistakes/new" className="btn btn-primary">
              上传第一道错题
            </Link>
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
                  <span className="spacer" />
                  <span className="caption">{formatDate(m.created_at)}</span>
                </div>
                <h3 className="title-md">{m.source || '未填写来源'}</h3>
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
