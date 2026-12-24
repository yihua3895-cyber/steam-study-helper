import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDate, type TeacherMessageItem } from '../api';
import { useAuth } from '../auth';
import { MathText } from '../components/MathText';

export function TeacherMessagesPage() {
  const { refresh } = useAuth();
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'class_review' | 'replied'>('all');
  const [items, setItems] = useState<TeacherMessageItem[]>([]);
  const [counts, setCounts] = useState({ open: 0, replied: 0, class_review: 0, total: 0 });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [batchSameQ, setBatchSameQ] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const qs = statusFilter === 'all' ? '' : `?status=${statusFilter}`;
      const res = await api<{
        items: TeacherMessageItem[];
        counts: { open: number; replied: number; class_review: number; total: number };
      }>(`/teacher/messages${qs}`);
      setItems(res.items);
      setCounts(res.counts);
      setSelectedId((prev) => {
        if (prev && res.items.some((m) => m.id === prev)) return prev;
        return res.items[0]?.id ?? null;
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const active = items.find((m) => m.id === selectedId) || null;

  useEffect(() => {
    if (active) {
      setReplyText(active.teacher_reply || '');
      setBatchSameQ(false);
    }
  }, [active?.id]);

  const submitReply = async (targetStatus: 'replied' | 'class_review') => {
    if (!active) return;
    if (targetStatus === 'replied' && !replyText.trim()) {
      setErr('请输入回复内容，或直接点击「加入课堂重点讲评」');
      return;
    }
    setBusy(true);
    setErr('');
    setToast('');
    try {
      const res = await api<{ ok: boolean; affected: number }>(`/teacher/messages/${active.id}/reply`, {
        method: 'POST',
        json: {
          reply: replyText.trim(),
          status: targetStatus,
          batch_same_question: batchSameQ,
        },
      });
      setToast(
        targetStatus === 'class_review'
          ? `已标记为「课堂重点讲评」并通知学生（共处理 ${res.affected} 条留言）`
          : `回复已发送至学生端（共处理 ${res.affected} 条留言）`,
      );
      setBatchSameQ(false);
      await Promise.all([load(), refresh()]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sameQuestionOpenCount = active
    ? items.filter((m) => m.question_id === active.question_id && m.status === 'open').length
    : 0;

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">人机协同闭环 · AI 转人工答疑</p>
          <h1 className="display-md">学生后台留言箱</h1>
          <p className="muted">
            学生在作业中问完 AI 仍未弄明白时一键转交，自动附带原题与 AI 对话上下文；老师可直接公式回复、批量回复或一键加入课堂讲评。
          </p>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: 20 }}>
        <button className={`tab${statusFilter === 'all' ? ' active' : ''}`} onClick={() => setStatusFilter('all')}>
          全部 ({counts.total})
        </button>
        <button className={`tab${statusFilter === 'open' ? ' active' : ''}`} onClick={() => setStatusFilter('open')}>
          待回复 ({counts.open})
        </button>
        <button
          className={`tab${statusFilter === 'class_review' ? ' active' : ''}`}
          onClick={() => setStatusFilter('class_review')}
        >
          课堂讲评 ({counts.class_review})
        </button>
        <button className={`tab${statusFilter === 'replied' ? ' active' : ''}`} onClick={() => setStatusFilter('replied')}>
          已回复 ({counts.replied})
        </button>
      </div>

      {err && <div className="form-error" style={{ marginBottom: 16 }}>{err}</div>}
      {toast && <div className="tp-banner-ok" style={{ marginBottom: 16 }}>{toast}</div>}

      {loading ? (
        <div className="loading">正在加载留言箱…</div>
      ) : items.length === 0 ? (
        <div className="card tp-empty">
          <h3 className="title-md">当前筛选下暂无学生留言</h3>
          <p className="muted">学生如果在作业中与 AI 对话后仍有疑问，点击「还是没懂 · 留言给老师」后就会出现在这里。</p>
        </div>
      ) : (
        <div className="tp-inbox-grid">
          {/* 左栏：留言列表 */}
          <div className="stack" style={{ gap: 10 }}>
            {items.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`tp-inbox-item${selectedId === m.id ? ' active' : ''}`}
                onClick={() => setSelectedId(m.id)}
              >
                <div className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
                  <strong className="body-sm">
                    {m.display_student || m.student_name} · {m.question_label}
                  </strong>
                  <span
                    className={`tp-tag ${
                      m.status === 'open' ? 'tp-tag-alert' : m.status === 'class_review' ? 'tp-tag-accent' : 'tp-tag-ok'
                    }`}
                  >
                    {m.status === 'open' ? '待回复' : m.status === 'class_review' ? '课堂讲评' : '已回复'}
                  </span>
                </div>
                <div className="caption">
                  {m.class_name} · {m.assignment_title}
                </div>
                <div className="body-sm muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
                  {m.student_note}
                </div>
                <div className="caption">{formatDate(m.created_at)}</div>
              </button>
            ))}
          </div>

          {/* 右栏：上下文 + 回复工作区 */}
          {active && (
            <div className="card stack">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="row" style={{ gap: 8 }}>
                  <strong className="title-md">
                    {active.display_student || active.student_name}
                  </strong>
                  <span className="tp-tag">{active.class_name}</span>
                  <span className="tp-tag tp-tag-soft">{active.question_label}</span>
                  {active.kp_name && (
                    <span className="tp-tag tp-tag-soft">
                      {active.section_code} {active.section_name}
                    </span>
                  )}
                </div>
                <Link to={`/teacher/assignments/${active.assignment_id}`} className="caption">
                  查看作业学情 →
                </Link>
              </div>

              {/* 原题卡片 */}
              <div className="tp-subbox" style={{ marginTop: 0 }}>
                <div className="caption" style={{ marginBottom: 4 }}>
                  📘 关联作业原题（{active.assignment_title}）
                </div>
                <div className="tp-stem">
                  <MathText text={active.question_stem || ''} />
                </div>
                {active.question_answer && (
                  <div className="caption" style={{ marginTop: 8 }}>
                    教师参考答案：<MathText text={active.question_answer} />
                  </div>
                )}
              </div>

              {/* 自动附带的 AI 对话记录 */}
              {active.ai_chat_history && active.ai_chat_history.length > 0 && (
                <div className="tp-subbox tp-chat-box" style={{ marginTop: 0 }}>
                  <div className="caption" style={{ marginBottom: 8 }}>
                    ✦ 学生此前与 AI 的对话上下文（帮你一眼看清 AI 讲到哪一步没讲通）
                  </div>
                  <div className="tp-chat-list">
                    {active.ai_chat_history.map((c, idx) => (
                      <div key={idx} className={`tp-chat-bubble ${c.role}`}>
                        <div className="caption" style={{ marginBottom: 2 }}>
                          {c.role === 'user' ? active.display_student || '学生' : 'AI 助教'}
                        </div>
                        <MathText text={c.content} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 学生补充困惑 */}
              <div className="tp-subbox" style={{ marginTop: 0, borderLeft: '3px solid var(--primary)' }}>
                <div className="caption" style={{ marginBottom: 4 }}>💬 学生留言内容：</div>
                <div className="body-sm" style={{ color: 'var(--ink)' }}>
                  <MathText text={active.student_note} />
                </div>
              </div>

              {/* 教师回复表单 */}
              <div className="stack" style={{ gap: 10 }}>
                <div className="field">
                  <label>教师回复（支持 LaTeX 公式，如 $\dfrac{'{x-4}'}{'{x+2}'} \le 0$）</label>
                  <textarea
                    className="textarea"
                    rows={4}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="写下你的点拨或标准书写提示，学生将在对应作业题下直接看到…"
                  />
                </div>

                {replyText.trim() && (
                  <div className="tp-subbox" style={{ marginTop: 0 }}>
                    <div className="caption" style={{ marginBottom: 4 }}>公式渲染预览：</div>
                    <MathText text={replyText} />
                  </div>
                )}

                {sameQuestionOpenCount > 1 && (
                  <label className="row body-sm" style={{ cursor: 'pointer', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={batchSameQ}
                      onChange={(e) => setBatchSameQ(e.target.checked)}
                    />
                    <span>同时批量回复本题下其余 {sameQuestionOpenCount - 1} 条待处理留言</span>
                  </label>
                )}

                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => void submitReply('class_review')}
                  >
                    📢 加入课堂统一讲评并通知学生
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void submitReply('replied')}
                  >
                    {busy ? '发送中…' : '发送回复'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
