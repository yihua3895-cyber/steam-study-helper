import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ERROR_CAUSES, imageUrl, type Mistake, type PipelineState } from '../api';
import { MathText } from '../components/MathText';
import { compressImage } from '../imageCompress';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_RAW_BYTES = 20 * 1024 * 1024;
const MAX_IMAGES = 6;

export function MistakeFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();

  const [stem, setStem] = useState('');
  const [origStem, setOrigStem] = useState('');
  const [pipelineState, setPipelineState] = useState<PipelineState>('manual');
  const [errorCauses, setErrorCauses] = useState<string[]>([]);
  const [errorNote, setErrorNote] = useState('');
  const [existingImages, setExistingImages] = useState<number[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!editing);
  const fileInput = useRef<HTMLInputElement>(null);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  useEffect(() => {
    if (!id) return;
    api<{ item: Mistake }>(`/mistakes/${id}`).then(
      ({ item }) => {
        setStem(item.stem);
        setOrigStem(item.stem);
        setPipelineState(item.pipeline_state);
        setErrorCauses(item.error_causes);
        setErrorNote(item.error_note);
        setExistingImages(item.image_ids);
        setLoaded(true);
      },
      (e) => setErr((e as Error).message),
    );
  }, [id]);

  const toggleCause = (c: string) =>
    setErrorCauses((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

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
        setErr(`「${f.name}」超过 20MB`);
        continue;
      }
      if (existingImages.length + next.length >= MAX_IMAGES) {
        setErr(`每道错题最多 ${MAX_IMAGES} 张图片`);
        break;
      }
      next.push(f);
    }
    setFiles(next);
  };

  const removeExisting = async (imgId: number) => {
    if (!confirm('删除这张图片？')) return;
    try {
      await api(`/images/${imgId}`, { method: 'DELETE' });
      setExistingImages((l) => l.filter((x) => x !== imgId));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const uploadSelectedFiles = async (mistakeId: number): Promise<boolean> => {
    if (files.length === 0) return true;
    const body = new FormData();
    for (const f of files) {
      const ready = await compressImage(f);
      if (ready.size > MAX_BYTES) {
        setErr(`「${f.name}」压缩后仍超过 5MB，请裁切后再上传`);
        return false;
      }
      body.append('files', ready);
    }
    await api<{ image_ids: number[] }>(`/mistakes/${mistakeId}/images`, { method: 'POST', body });
    return true;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');

    if (!editing && files.length === 0) {
      setErr('请至少拍摄或选择 1 张题目照片');
      return;
    }

    setBusy(true);
    try {
      if (!editing) {
        const { item } = await api<{ item: Mistake }>('/mistakes', {
          method: 'POST',
          json: { error_causes: errorCauses, error_note: errorNote },
        });
        try {
          const ok = await uploadSelectedFiles(item.id);
          if (!ok) {
            setBusy(false);
            navigate(`/mistakes/${item.id}/edit`, { replace: true });
            return;
          }
        } catch (upErr) {
          setBusy(false);
          setErr(`错题已创建，但图片上传失败：${(upErr as Error).message}`);
          navigate(`/mistakes/${item.id}/edit`, { replace: true });
          return;
        }
        await api('/jobs', { method: 'POST', json: { mistake_id: item.id, kind: 'transcribe' } });
        navigate(`/mistakes/${item.id}`);
        return;
      }

      await api<{ item: Mistake }>(`/mistakes/${id}`, {
        method: 'PUT',
        json: { stem, error_causes: errorCauses, error_note: errorNote },
      });

      if (files.length > 0) {
        const ok = await uploadSelectedFiles(Number(id));
        if (!ok) {
          setBusy(false);
          return;
        }
      }

      const stemChanged = stem.trim() !== origStem.trim();
      if (
        stemChanged &&
        stem.trim() &&
        (pipelineState === 'ready' || pipelineState === 'failed' || pipelineState === 'solving' || pipelineState === 'manual') &&
        confirm('题干已修改，原有答案与讲解已失效。是否立即按新题干重新解题并生成讲解？')
      ) {
        await api(`/mistakes/${id}/confirm`, { method: 'POST', json: { stem: stem.trim() } });
      }

      navigate(`/mistakes/${id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  if (!loaded) return <div className="loading">{err || '加载中…'}</div>;

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">{editing ? '编辑错题' : '拍单题'}</p>
          <h1 className="display-lg">{editing ? '修改题干与备注' : '拍一道错题'}</h1>
          <p className="muted">
            {editing
              ? '来源、知识点、答案和订正过程由 Agent 自动维护；这里只需修正题干或补充错因。'
              : '只需上传题目照片，Agent 会自动识别题干、整理知识点，待你核对题干后自动验算求解并生成讲解网页。'}
          </p>
        </div>
      </div>

      <form onSubmit={submit}>
        <div className="stack" style={{ gap: 24, maxWidth: 820 }}>
          <section className="card stack">
            <h2 className="title-lg">题目照片</h2>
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
              <p className="title-sm">点击选择或把题目照片拖到这里</p>
              <p className="hint" style={{ margin: '6px 0 0' }}>
                JPG / PNG / WebP，大图会自动压缩，最多 {MAX_IMAGES} 张；建议单题正拍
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

            {(existingImages.length > 0 || files.length > 0) && (
              <div className="thumbs">
                {existingImages.map((imgId) => (
                  <div key={`e${imgId}`} className="thumb">
                    <img src={imageUrl(imgId)} alt="" />
                    <button type="button" onClick={() => removeExisting(imgId)} aria-label="删除图片">
                      ×
                    </button>
                  </div>
                ))}
                {files.map((f, i) => (
                  <div key={`n${i}`} className="thumb">
                    <img src={previews[i]} alt={f.name} />
                    <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="移除图片">
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {editing && (
            <section className="card stack">
              <h2 className="title-lg">题干</h2>
              <div className="field">
                <label htmlFor="stem">题干文本（公式用 $…$ 包裹）</label>
                <textarea
                  id="stem"
                  className="textarea"
                  rows={5}
                  value={stem}
                  placeholder="例如：解不等式 $\frac{x-3}{x+1} \le 0$"
                  onChange={(e) => setStem(e.target.value)}
                />
                <div className="math-preview">{stem && <MathText text={stem} />}</div>
              </div>
            </section>
          )}

          {editing ? (
            <section className="card-cream stack">
              <h2 className="title-lg">错因与卡点（可选）</h2>
              <div className="row">
                {ERROR_CAUSES.map((c) => (
                  <button
                    type="button"
                    key={c}
                    className={`chip${errorCauses.includes(c) ? ' on' : ''}`}
                    onClick={() => toggleCause(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="field">
                <label htmlFor="error_note">卡在哪一步</label>
                <textarea
                  id="error_note"
                  className="textarea"
                  style={{ fontFamily: 'var(--font-body)' }}
                  value={errorNote}
                  onChange={(e) => setErrorNote(e.target.value)}
                  placeholder="例如：没考虑分母为 0 或退化成一次方程"
                />
              </div>
            </section>
          ) : (
            <details className="card-cream details-box">
              <summary className="title-md">补充错因 / 卡点（可选）</summary>
              <div className="stack" style={{ marginTop: 16 }}>
                <div className="row">
                  {ERROR_CAUSES.map((c) => (
                    <button
                      type="button"
                      key={c}
                      className={`chip${errorCauses.includes(c) ? ' on' : ''}`}
                      onClick={() => toggleCause(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="field">
                  <label htmlFor="error_note">卡在哪一步</label>
                  <textarea
                    id="error_note"
                    className="textarea"
                    style={{ fontFamily: 'var(--font-body)' }}
                    value={errorNote}
                    onChange={(e) => setErrorNote(e.target.value)}
                    placeholder="例如：没考虑 A 为空集的情况"
                  />
                </div>
              </div>
            </details>
          )}

          {err && <div className="form-error">{err}</div>}

          <div className="form-actions">
            <Link to={editing ? `/mistakes/${id}` : '/mistakes'} className="btn btn-secondary">
              取消
            </Link>
            <button className="btn btn-primary" disabled={busy}>
              {busy
                ? editing
                  ? '保存中…'
                  : '正在上传并创建识别任务…'
                : editing
                  ? '保存修改'
                  : '上传并开始识别'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
