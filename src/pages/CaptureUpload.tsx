import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ERROR_CAUSES, formatDate, PAPER_STATUS_LABEL, type PaperImport } from '../api';
import { compressImage } from '../imageCompress';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_RAW_BYTES = 25 * 1024 * 1024;

export function CaptureUploadPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [splitSubquestions, setSplitSubquestions] = useState(true);
  const [errorCauses, setErrorCauses] = useState<string[]>([]);
  const [errorNote, setErrorNote] = useState('');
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

  const toggleCause = (c: string) => {
    if (busy) return;
    setErrorCauses((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));
  };

  const addFiles = (list: FileList | null) => {
    if (busy || !list) return;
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
    if (busy) return;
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
      setErr('请至少拍摄或选择 1 张题目或试卷照片');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      if (title.trim()) form.append('title', title.trim());
      form.append('split_subquestions', splitSubquestions ? '1' : '0');
      if (errorCauses.length > 0) form.append('error_causes', JSON.stringify(errorCauses));
      if (errorNote.trim()) form.append('error_note', errorNote.trim());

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
          <p className="caption-upper">拍照录题</p>
          <h1 className="display-lg">拍单题 · 拍大题 · 传整张试卷</h1>
          <p className="muted">
            无论拍 1 道单题、1 道含 (1)(2)(3) 的多小问大题，还是多页整张试卷，直接上传照片即可自动摆正、切分题目与小问，确认勾选后导入错题本。
          </p>
        </div>
      </div>

      <form onSubmit={submit}>
        <div className="stack" style={{ gap: 24, maxWidth: 860 }}>
          <section className="card stack">
            <div className="field">
              <label htmlFor="capture-title">来源 / 试卷名称（可选）</label>
              <input
                id="capture-title"
                className="input"
                value={title}
                disabled={busy}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="留空时 Agent 会尝试从图片自动识别，例如：高一上期中数学卷 / 作业第 12 页"
              />
            </div>

            <div
              className={`dropzone${over ? ' over' : ''}`}
              role="button"
              tabIndex={busy ? -1 : 0}
              aria-disabled={busy}
              onClick={() => !busy && fileInput.current?.click()}
              onKeyDown={(e) => {
                if (busy) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInput.current?.click();
                }
              }}
              onDragOver={(e) => {
                if (busy) return;
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                if (!busy) addFiles(e.dataTransfer.files);
              }}
            >
              <p className="title-sm">点击拍照 / 选择照片，或把图片拖到这里</p>
              <p className="hint" style={{ margin: '6px 0 0' }}>
                支持 JPG / PNG / WebP，单张或多页不限；横拍或歪拍也没关系，Agent 会自动摆正
              </p>
              <input
                ref={fileInput}
                type="file"
                accept={ALLOWED.join(',')}
                multiple
                disabled={busy}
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
                  已选 {files.length} 张照片{files.length > 1 ? '（按从左到右顺序切分）' : ''}
                </p>
                <div className="thumbs">
                  {files.map((f, i) => (
                    <div key={`${f.name}-${i}`} className="thumb">
                      <img src={previews[i]} alt={`第 ${i + 1} 页`} />
                      <span className="thumb-page-tag">第 {i + 1} 页</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => !busy && setFiles(files.filter((_, j) => j !== i))}
                        aria-label="移除该页"
                      >
                        ×
                      </button>
                      {files.length > 1 && (
                        <div className="thumb-order">
                          <button
                            type="button"
                            disabled={busy || i === 0}
                            onClick={() => move(i, -1)}
                            aria-label="前移一页"
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            disabled={busy || i === files.length - 1}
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

            <label className="capture-option-row">
              <input
                type="checkbox"
                checked={splitSubquestions}
                disabled={busy}
                onChange={(e) => setSplitSubquestions(e.target.checked)}
              />
              <span className="stack" style={{ gap: 2 }}>
                <strong className="body-sm" style={{ color: 'var(--ink)' }}>
                  自动拆大题小问（推荐）
                </strong>
                <span className="caption">
                  遇到包含 (1)(2)(3) 等多道小问的大题时，自动拆成独立小问卡片，支持只勾选做错的小问并自动补全公共题干（选择题选项不会拆）
                </span>
              </span>
            </label>
          </section>

          <details className="card-cream details-box">
            <summary className="title-md">补充默认错因 / 卡点（可选）</summary>
            <div className="stack" style={{ marginTop: 16 }}>
              <p className="caption" style={{ margin: 0 }}>
                这里填写的错因与卡点会自动带入本次勾选导入的错题，导入后仍可逐题单独修改。
              </p>
              <div className="row">
                {ERROR_CAUSES.map((c) => (
                  <button
                    type="button"
                    key={c}
                    disabled={busy}
                    className={`chip${errorCauses.includes(c) ? ' on' : ''}`}
                    onClick={() => toggleCause(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="field">
                <label htmlFor="capture-error-note">卡在哪一步</label>
                <textarea
                  id="capture-error-note"
                  className="textarea"
                  style={{ fontFamily: 'var(--font-body)' }}
                  value={errorNote}
                  disabled={busy}
                  onChange={(e) => setErrorNote(e.target.value)}
                  placeholder="例如：没考虑分母为 0、漏讨论参数 a = 0 的退化情况"
                />
              </div>
            </div>
          </details>

          {err && <div className="form-error">{err}</div>}

          <div className="form-actions">
            <Link to="/mistakes" className="btn btn-secondary">
              返回错题本
            </Link>
            <button className="btn btn-primary" disabled={busy || files.length === 0}>
              {busy
                ? '正在上传并开始识别切分…'
                : files.length > 1
                  ? `上传 ${files.length} 页并识别切题`
                  : '上传并识别切题'}
            </button>
          </div>
        </div>
      </form>

      {recent.length > 0 && (
        <section className="stack" style={{ marginTop: 40, maxWidth: 860 }}>
          <h2 className="title-lg">最近的拍照录题记录</h2>
          <div className="stack" style={{ gap: 10 }}>
            {recent.map((p) => (
              <Link key={p.id} to={`/papers/${p.id}`} className="card row paper-recent-row">
                <div>
                  <div className="title-sm">{p.title || `拍照录题 #${p.id}`}</div>
                  <div className="caption">
                    {p.page_count} 页 · {p.split_subquestions === false ? '整题切分' : '已拆大题小问'} ·{' '}
                    {formatDate(p.created_at)}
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
