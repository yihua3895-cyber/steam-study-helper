import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatDate, PAPER_STATUS_LABEL, type PaperImport } from '../api';
import { compressImage } from '../imageCompress';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_RAW_BYTES = 25 * 1024 * 1024;

export function PaperNewPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<PaperImport[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  useEffect(() => {
    api<{ items: PaperImport[] }>('/papers').then(
      (r) => setRecent(r.items),
      () => undefined,
    );
  }, []);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setErr('');
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!ALLOWED.includes(f.type)) {
        setErr('只支持 JPG、PNG、WebP 图片');
        continue;
      }
      if (f.size > MAX_RAW_BYTES) {
        setErr(`「${f.name}」超过 25MB`);
        continue;
      }
      next.push(f);
    }
    setFiles(next);
  };

  const move = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= files.length) return;
    const copy = [...files];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setFiles(copy);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (files.length === 0) {
      setErr('请至少上传 1 页试卷照片');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      if (title.trim()) form.append('title', title.trim());
      for (const f of files) {
        const ready = await compressImage(f);
        if (ready.size > MAX_BYTES) {
          setBusy(false);
          setErr(`「${f.name}」压缩后仍超过 10MB，请降低分辨率后重试`);
          return;
        }
        form.append('files', ready);
      }
      const res = await api<{ paper: PaperImport }>('/papers', { method: 'POST', body: form });
      navigate(`/papers/${res.paper.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">传整张试卷</p>
          <h1 className="display-lg">整卷拍照导入</h1>
          <p className="muted">
            一次上传整份试卷的多页照片，Agent 会自动摆正方向、切出所有试题并预勾疑似错题，勾选后批量导入错题本。
          </p>
        </div>
      </div>

      <form onSubmit={submit}>
        <div className="stack" style={{ gap: 24, maxWidth: 860 }}>
          <section className="card stack">
            <div className="field">
              <label htmlFor="paper-title">试卷名称（可选）</label>
              <input
                id="paper-title"
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="留空时 Agent 会尝试从卷头自动识别，例如：高一上期中数学卷"
              />
            </div>

            <div
              className={`dropzone${over ? ' over' : ''}`}
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => (e.preventDefault(), setOver(true))}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                addFiles(e.dataTransfer.files);
              }}
            >
              <p className="title-sm">点击选择或把多页试卷照片拖到这里</p>
              <p className="hint" style={{ margin: '6px 0 0' }}>
                支持 JPG / PNG / WebP，页数不限；横拍也没关系，Agent 会自动摆正
              </p>
              <input
                ref={fileInput}
                type="file"
                accept={ALLOWED.join(',')}
                multiple
                hidden
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {files.length > 0 && (
              <>
                <p className="caption" style={{ margin: 0 }}>
                  已选 {files.length} 页（按从左到右顺序切分）
                </p>
                <div className="thumbs">
                  {files.map((f, i) => (
                    <div key={`${f.name}-${i}`} className="thumb">
                      <img src={previews[i]} alt={`第 ${i + 1} 页`} />
                      <span className="thumb-page-tag">第 {i + 1} 页</span>
                      <button
                        type="button"
                        onClick={() => setFiles(files.filter((_, j) => j !== i))}
                        aria-label="移除该页"
                      >
                        ×
                      </button>
                      {files.length > 1 && (
                        <div className="thumb-order">
                          <button
                            type="button"
                            disabled={i === 0}
                            onClick={() => move(i, -1)}
                            aria-label="前移一页"
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            disabled={i === files.length - 1}
                            onClick={() => move(i, 1)}
                            aria-label="后移一页"
                          >
                            →
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {err && <div className="form-error">{err}</div>}

          <div className="form-actions">
            <Link to="/mistakes" className="btn btn-secondary">
              返回错题本
            </Link>
            <button className="btn btn-primary" disabled={busy || files.length === 0}>
              {busy ? '正在上传并创建切题任务…' : `上传 ${files.length || ''} 页并开始切题`}
            </button>
          </div>
        </div>
      </form>

      {recent.length > 0 && (
        <section className="stack" style={{ marginTop: 40, maxWidth: 860 }}>
          <h2 className="title-lg">最近的试卷导入</h2>
          <div className="stack" style={{ gap: 10 }}>
            {recent.map((p) => (
              <Link key={p.id} to={`/papers/${p.id}`} className="card row paper-recent-row">
                <div>
                  <div className="title-sm">{p.title || `试卷导入 #${p.id}`}</div>
                  <div className="caption">
                    {p.page_count} 页 · {formatDate(p.created_at)}
                  </div>
                </div>
                <span className="spacer" />
                <span className="badge badge-outline">{PAPER_STATUS_LABEL[p.status]}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
