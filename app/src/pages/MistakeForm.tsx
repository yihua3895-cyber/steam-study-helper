import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  ERROR_CAUSES,
  imageUrl,
  OCR_TEXT_FIELDS,
  parseOcrDraft,
  STATUS_LABEL,
  type KnowledgePoint,
  type Mistake,
  type MistakeInput,
  type OcrDraft,
  type Status,
} from '../api';
import { MathText } from '../components/MathText';
import { isActiveJob, useAiJob } from '../useAiJob';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 6;

const EMPTY: MistakeInput = {
  source: '',
  stem: '',
  my_answer: '',
  correct_answer: '',
  error_causes: [],
  error_note: '',
  correction: '',
  status: 'todo',
  kp_ids: [],
};

function LatexField(props: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <textarea
        id={props.id}
        className="textarea"
        rows={props.rows ?? 3}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <div className="math-preview">{props.value && <MathText text={props.value} />}</div>
    </div>
  );
}

export function MistakeFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState<MistakeInput>(EMPTY);
  const [kps, setKps] = useState<KnowledgePoint[]>([]);
  const [existingImages, setExistingImages] = useState<number[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!editing);
  const [autoRecognize, setAutoRecognize] = useState(true);
  const [notice, setNotice] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const ocr = useAiJob(id ? Number(id) : undefined, 'ocr');
  const awaitingOcr = useRef(false);
  const draft = useMemo(() => (ocr.job?.status === 'done' ? parseOcrDraft(ocr.job.result) : null), [ocr.job]);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  useEffect(() => {
    api<{ items: KnowledgePoint[] }>('/knowledge-points').then((r) => setKps(r.items), () => undefined);
  }, []);

  useEffect(() => {
    if (!id) return;
    api<{ item: Mistake }>(`/mistakes/${id}`).then(
      ({ item }) => {
        setForm({
          source: item.source,
          stem: item.stem,
          my_answer: item.my_answer,
          correct_answer: item.correct_answer,
          error_causes: item.error_causes,
          error_note: item.error_note,
          correction: item.correction,
          status: item.status,
          kp_ids: item.knowledge_points.map((k) => k.id),
        });
        setExistingImages(item.image_ids);
        setLoaded(true);
      },
      (e) => setErr((e as Error).message),
    );
  }, [id]);

  const set = <K extends keyof MistakeInput>(key: K, value: MistakeInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  /** overwrite 为 false 时只填空白项，不覆盖已经手写的内容。 */
  const applyDraft = (d: OcrDraft, overwrite: boolean) =>
    setForm((f) => {
      const next = { ...f };
      for (const key of OCR_TEXT_FIELDS) if (d[key] && (overwrite || !f[key].trim())) next[key] = d[key];
      if (d.kp_ids.length && (overwrite || f.kp_ids.length === 0)) next.kp_ids = d.kp_ids;
      return next;
    });

  // 本页看到识别任务从进行中变为完成时，自动把结果填进空白项
  useEffect(() => {
    if (isActiveJob(ocr.job)) awaitingOcr.current = true;
    else if (ocr.job && awaitingOcr.current && loaded) {
      awaitingOcr.current = false;
      if (draft) {
        applyDraft(draft, false);
        setNotice('识别结果已填入空白项，请对照照片核对后保存。');
      }
    }
  }, [ocr.job, draft, loaded]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setErr('');
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!ALLOWED.includes(f.type)) {
        setErr('只支持 JPG、PNG、WebP 图片');
        continue;
      }
      if (f.size > MAX_BYTES) {
        setErr(`「${f.name}」超过 5MB`);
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

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    setNotice('');
    if (!form.source.trim() && !form.stem.trim() && existingImages.length + files.length === 0) {
      setErr('请上传题目照片，或至少填写题目来源或题干');
      return;
    }
    setBusy(true);
    try {
      const { item } = editing
        ? await api<{ item: Mistake }>(`/mistakes/${id}`, { method: 'PUT', json: form })
        : await api<{ item: Mistake }>('/mistakes', { method: 'POST', json: form });
      let uploaded: number[] = [];
      if (files.length) {
        const body = new FormData();
        files.forEach((f) => body.append('files', f));
        try {
          ({ image_ids: uploaded } = await api<{ image_ids: number[] }>(`/mistakes/${item.id}/images`, { method: 'POST', body }));
        } catch (upErr) {
          // 错题已保存，图片失败时转到编辑页让用户重试
          setBusy(false);
          setErr(`错题已保存，但图片上传失败：${(upErr as Error).message}`);
          if (!editing) navigate(`/mistakes/${item.id}/edit`, { replace: true });
          return;
        }
      }
      if (uploaded.length && autoRecognize) {
        // 留在编辑页等待识别结果，核对后再保存一次
        setExistingImages((list) => [...list, ...uploaded]);
        setFiles([]);
        setBusy(false);
        await ocr.start(item.id);
        if (!editing) navigate(`/mistakes/${item.id}/edit`, { replace: true });
        return;
      }
      navigate(`/mistakes/${item.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const chapters = useMemo(() => {
    const map = new Map<string, KnowledgePoint[]>();
    for (const k of kps) map.set(k.chapter, [...(map.get(k.chapter) ?? []), k]);
    return [...map.entries()];
  }, [kps]);

  if (!loaded) return <div className="loading">{err || '加载中…'}</div>;

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">{editing ? '编辑错题' : '新错题'}</p>
          <h1 className="display-lg">{editing ? '修改这道错题' : '上传一道错题'}</h1>
          <p className="muted">
            可以只拍照保存，再自动识别题目；手动输入时公式用 $…$ 包起来，例如 $\frac{'{x-3}{x+1}'} \le 0$。
          </p>
        </div>
      </div>

      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="stack" style={{ gap: 24 }}>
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
                <p className="title-sm">点击选择或把图片拖到这里</p>
                <p className="hint" style={{ margin: '6px 0 0' }}>
                  JPG / PNG / WebP，单张 ≤ 5MB，最多 {MAX_IMAGES} 张；仅自己可见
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
              {files.length > 0 && (
                <label className="row body-sm">
                  <input type="checkbox" checked={autoRecognize} onChange={(e) => setAutoRecognize(e.target.checked)} />
                  保存后自动识别题目，结果会先填进表单供你核对
                </label>
              )}
            </section>

            {editing && (
              <section className="card stack">
                <div className="row">
                  <h2 className="title-lg">自动识别</h2>
                  <span className="spacer" />
                  {!isActiveJob(ocr.job) && existingImages.length > 0 && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void ocr.start()} disabled={ocr.busy}>
                      {ocr.busy ? '正在创建任务…' : ocr.job ? '重新识别' : '识别已保存的照片'}
                    </button>
                  )}
                </div>
                {existingImages.length === 0 && <p className="muted body-sm">先上传并保存题目照片，再自动识别。</p>}
                {ocr.job?.status === 'pending' && <p className="muted body-sm">任务已排队，等待本地 worker 领取…</p>}
                {ocr.job?.status === 'processing' && <p className="muted body-sm">正在识别照片，完成后会自动填入空白项。</p>}
                {ocr.job?.status === 'failed' && <div className="form-error">{ocr.job.error || '识别失败，请检查 worker 日志后重试。'}</div>}
                {ocr.job?.status === 'done' && !draft && <div className="form-error">识别结果格式不正确，请重新识别。</div>}
                {ocr.error && <div className="form-error">{ocr.error}</div>}
                {notice && <p className="hint">{notice}</p>}
                {draft && (
                  <>
                    {draft.notes && <p className="hint">需要核对：{draft.notes}</p>}
                    <div className="math-preview">
                      <MathText text={draft.stem} />
                    </div>
                    <div className="row">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyDraft(draft, false)}>
                        填入空白项
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyDraft(draft, true)}>
                        全部覆盖
                      </button>
                    </div>
                  </>
                )}
              </section>
            )}

            <section className="card stack">
              <h2 className="title-lg">题目</h2>
              <div className="field">
                <label htmlFor="source">题目来源</label>
                <input
                  id="source"
                  className="input"
                  value={form.source}
                  onChange={(e) => set('source', e.target.value)}
                  placeholder="例如：高一上期中卷 · 第 15 题"
                />
              </div>
              <LatexField id="stem" label="题干" rows={5} value={form.stem} onChange={(v) => set('stem', v)} placeholder="可以只写关键条件，照片里有完整题目" />
              <LatexField id="my_answer" label="我的答案" value={form.my_answer} onChange={(v) => set('my_answer', v)} />
              <LatexField id="correct_answer" label="正确答案" value={form.correct_answer} onChange={(v) => set('correct_answer', v)} />
            </section>
          </div>

          <div className="stack" style={{ gap: 24 }}>
            <section className="card-cream stack">
              <h2 className="title-lg">为什么错</h2>
              <div className="row">
                {ERROR_CAUSES.map((c) => (
                  <button
                    type="button"
                    key={c}
                    className={`chip${form.error_causes.includes(c) ? ' on' : ''}`}
                    onClick={() => set('error_causes', toggle(form.error_causes, c))}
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
                  value={form.error_note}
                  onChange={(e) => set('error_note', e.target.value)}
                  placeholder="例如：没考虑 A 为空集的情况"
                />
              </div>
            </section>

            <section className="card stack">
              <h2 className="title-lg">知识点</h2>
              {chapters.map(([chapter, list]) => (
                <div key={chapter} className="kp-group">
                  <span className="caption">{chapter}</span>
                  <div className="row">
                    {list.map((k) => (
                      <button
                        type="button"
                        key={k.id}
                        className={`chip${form.kp_ids.includes(k.id) ? ' on' : ''}`}
                        onClick={() => set('kp_ids', toggle(form.kp_ids, k.id))}
                      >
                        {k.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </section>

            <section className="card stack">
              <h2 className="title-lg">订正</h2>
              <div className="field">
                <span className="label">状态</span>
                <div className="tabs">
                  {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                    <button type="button" key={s} className={`tab${form.status === s ? ' active' : ''}`} onClick={() => set('status', s)}>
                      <span className={`dot dot-${s}`} style={{ marginRight: 6 }} />
                      {STATUS_LABEL[s]}
                    </button>
                  ))}
                </div>
              </div>
              <LatexField id="correction" label="订正过程" rows={5} value={form.correction} onChange={(v) => set('correction', v)} placeholder="重新做一遍，写下正确的关键步骤" />
            </section>
          </div>
        </div>

        {err && (
          <div className="form-error" style={{ marginTop: 24 }}>
            {err}
          </div>
        )}
        <div className="form-actions">
          <Link to={editing ? `/mistakes/${id}` : '/mistakes'} className="btn btn-secondary">
            取消
          </Link>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? '保存中…' : editing ? '保存修改' : '保存到错题本'}
          </button>
        </div>
      </form>
    </div>
  );
}
