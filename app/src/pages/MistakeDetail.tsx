import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatDate, imageUrl, STATUS_LABEL, type AiJob, type AiJobStatus, type Mistake, type Status } from '../api';
import { MathText } from '../components/MathText';
import { StatusBadge } from './MistakeList';

const JOB_LABEL: Record<AiJobStatus, string> = {
  pending: '等待 worker',
  processing: '正在生成',
  done: '已完成',
  failed: '生成失败',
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
  const navigate = useNavigate();
  const [m, setM] = useState<Mistake | null>(null);
  const [err, setErr] = useState('');
  const [showAnswer, setShowAnswer] = useState(false);
  const [aiJob, setAiJob] = useState<AiJob | null>(null);
  const [aiErr, setAiErr] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPollTick, setAiPollTick] = useState(0);

  useEffect(() => {
    api<{ item: Mistake }>(`/mistakes/${id}`).then(
      (r) => setM(r.item),
      (e) => setErr((e as Error).message),
    );
  }, [id]);

  useEffect(() => {
    const mistakeId = Number(id);
    if (!Number.isInteger(mistakeId) || mistakeId <= 0) return;
    api<{ job: AiJob | null }>(`/jobs?mistake_id=${mistakeId}`).then(
      (r) => setAiJob(r.job),
      (e) => setAiErr((e as Error).message),
    );
  }, [id]);

  useEffect(() => {
    if (!aiJob || (aiJob.status !== 'pending' && aiJob.status !== 'processing')) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const r = await api<{ job: AiJob }>(`/jobs/${aiJob.id}`);
        if (cancelled) return;
        setAiJob(r.job);
        setAiErr('');
      } catch (e) {
        if (cancelled) return;
        setAiErr((e as Error).message);
        setAiPollTick((n) => n + 1);
      }
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [aiJob, aiPollTick]);

  const startExplain = async () => {
    setAiBusy(true);
    setAiErr('');
    try {
      const r = await api<{ job: AiJob }>('/jobs', { method: 'POST', json: { mistake_id: Number(id) } });
      setAiJob(r.job);
    } catch (e) {
      setAiErr((e as Error).message);
    } finally {
      setAiBusy(false);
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

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption">
            <Link to="/mistakes">错题本</Link> / 第 {m.id} 题 · {formatDate(m.created_at)}
          </p>
          <h1 className="display-lg">{m.source || '未填写来源'}</h1>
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

      {err && <div className="form-error" style={{ marginBottom: 24 }}>{err}</div>}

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
          <section className="card stack">
            <div className="row">
              <StatusBadge status={m.status} />
              {m.error_causes.map((c) => (
                <span key={c} className="badge">
                  {c}
                </span>
              ))}
            </div>
            <Block label="题干" text={m.stem} />
            <Block label="我的答案" text={m.my_answer} />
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

          {showAnswer ? (
            <section className="card-cream stack">
              <div className="row">
                <h2 className="title-lg">答案与订正</h2>
                <span className="spacer" />
                <button className="btn btn-secondary btn-sm" onClick={() => setShowAnswer(false)}>
                  遮住答案
                </button>
              </div>
              <Block label="正确答案" text={m.correct_answer} />
              <Block label="订正过程" text={m.correction} empty="还没有写订正过程" />
            </section>
          ) : (
            <section className="answer-cover">
              <h2 className="display-sm">先自己重做一遍</h2>
              <p className="muted">答案和订正过程已遮住，做完再看。</p>
              <button className="btn btn-primary" onClick={() => setShowAnswer(true)}>
                显示答案
              </button>
            </section>
          )}

          <section className="card stack">
            <div className="row">
              <h2 className="title-md">AI 思路讲解</h2>
              <span className="spacer" />
              {aiJob && <span className="badge badge-outline">{JOB_LABEL[aiJob.status]}</span>}
            </div>
            <p className="muted body-sm">
              由本地 worker 异步处理。未配置模型密钥时使用模拟结果，用来验证完整任务流程。
            </p>
            {aiErr && <div className="form-error">{aiErr}</div>}
            {!aiJob && (
              <button className="btn btn-secondary" onClick={startExplain} disabled={aiBusy}>
                {aiBusy ? '正在创建任务…' : '生成思路讲解'}
              </button>
            )}
            {(aiJob?.status === 'pending' || aiJob?.status === 'processing') && (
              <div className="answer-cover">
                <p className="title-sm">{aiJob.status === 'pending' ? '任务已排队' : '正在生成讲解'}</p>
                <p className="muted">
                  {aiJob.status === 'pending'
                    ? '等待本地 worker 领取任务，请确认 worker 已启动。'
                    : '结果生成后会自动显示，不需要刷新页面。'}
                </p>
              </div>
            )}
            {aiJob?.status === 'done' &&
              (showAnswer ? (
                <MathText text={aiJob.result} />
              ) : (
                <div className="answer-cover">
                  <p className="title-sm">讲解已生成</p>
                  <p className="muted">先自己重做，显示答案后再查看讲解。</p>
                </div>
              ))}
            {aiJob?.status === 'failed' && (
              <div className="form-error">{aiJob.error || '讲解生成失败，请检查 worker 日志后重试。'}</div>
            )}
            {(aiJob?.status === 'done' || aiJob?.status === 'failed') && (
              <div>
                <button className="btn btn-secondary" onClick={startExplain} disabled={aiBusy}>
                  {aiBusy ? '正在创建任务…' : '重新生成'}
                </button>
              </div>
            )}
          </section>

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
          </section>
        </div>
      </div>
    </div>
  );
}
