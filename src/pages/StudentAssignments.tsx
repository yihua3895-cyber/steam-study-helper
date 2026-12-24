import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  DIFFICULTY_LABEL,
  formatDate,
  HELP_ACTION_LABEL,
  SOURCE_FORMAT_LABEL,
  type AssignmentSummary,
  type Classroom,
  type Difficulty,
  type HelpActionType,
  type TeacherMessageItem,
} from '../api';
import { useAuth } from '../auth';
import { MathText } from '../components/MathText';

export function StudentAssignmentListPage() {
  const { refresh } = useAuth();
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [items, setItems] = useState<AssignmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteCode, setInviteCode] = useState('');
  const [joinMsg, setJoinMsg] = useState('');
  const [err, setErr] = useState('');
  const [joining, setJoining] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<{ classes: Classroom[]; items: AssignmentSummary[] }>('/student/assignments');
      setClasses(res.classes);
      setItems(res.items);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const joinClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setJoining(true);
    setErr('');
    setJoinMsg('');
    try {
      const res = await api<{ joined: boolean; class_info: Classroom }>('/classes/join', {
        method: 'POST',
        json: { invite_code: inviteCode.trim() },
      });
      setJoinMsg(`已成功加入「${res.class_info.name}」（${res.class_info.teacher_name || '任课教师'}）`);
      setInviteCode('');
      await Promise.all([load(), refresh()]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">班级作业 · 受控 AI 思路辅导</p>
          <h1 className="display-md">我的班级作业</h1>
          <p className="muted">
            做题卡壳时可直接点题号问 AI 获取苏格拉底启发，无需拍照打字；AI 没问明白可一键带上下文留言给老师。
          </p>
        </div>
        <form className="row join-class-bar" onSubmit={joinClass}>
          <input
            className="input"
            style={{ width: 170 }}
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            placeholder="输入邀请码如 SH2026"
            maxLength={12}
          />
          <button className="btn btn-primary" disabled={joining}>
            {joining ? '加入中…' : '加入班级'}
          </button>
        </form>
      </div>

      {err && <div className="form-error" style={{ marginBottom: 16 }}>{err}</div>}
      {joinMsg && <div className="tp-banner-ok" style={{ marginBottom: 16 }}>{joinMsg}</div>}

      <div className="row" style={{ marginBottom: 20 }}>
        {classes.length > 0 ? (
          classes.map((c) => (
            <span key={c.id} className="tp-pill">
              {c.name} · {c.teacher_name}（邀请码 {c.invite_code}）
            </span>
          ))
        ) : (
          <span className="muted body-sm">你还没有加入任何班级。可输入演示邀请码 <strong>SH2026</strong> 加入王老师的高一(3)班。</span>
        )}
      </div>

      {loading ? (
        <div className="loading">正在加载班级作业…</div>
      ) : items.length === 0 ? (
        <div className="card tp-empty">
          <h3 className="title-md">暂无已发布的班级作业</h3>
          <p className="muted">输入老师提供的班级邀请码（演示邀请码：SH2026）即可同步班级作业。</p>
        </div>
      ) : (
        <div className="tp-card-grid">
          {items.map((a) => (
            <Link key={a.id} to={`/assignments/${a.id}`} className="card tp-assign-card">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="tp-tag">{a.class_name}</span>
                <div className="row" style={{ gap: 6 }}>
                  {(a.unread_replies ?? 0) > 0 && (
                    <span className="tp-tag tp-tag-alert">老师新回复 {a.unread_replies}</span>
                  )}
                  <span className="tp-tag tp-tag-soft">
                    {a.ai_mode === 'guided' ? '苏格拉底引导' : '开放解析'}
                  </span>
                </div>
              </div>
              <h2 className="title-md" style={{ marginTop: 10 }}>{a.title}</h2>
              {a.description && <p className="body-sm muted" style={{ margin: '6px 0 0' }}>{a.description}</p>}
              <div className="tp-meta-row">
                <span>共 {a.question_count} 题</span>
                <span>我求助过 {a.my_helped_questions ?? 0} 题</span>
                <span>{SOURCE_FORMAT_LABEL[a.source_format] || '作业'}</span>
                <span>{formatDate(a.created_at)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

interface StudentQuestion {
  has_image: boolean;
  id: number;
  seq_no: number;
  label: string;
  stem: string;
  kp_id: number | null;
  chapter: string | null;
  section_code: string | null;
  section_name: string | null;
  kp_name: string | null;
  difficulty: Difficulty;
  hint: string;
  has_hint: boolean;
  answer: string;
  solution: string;
  unlocked_solution: boolean;
  my_help: {
    id: number;
    action_type: HelpActionType;
    channel: string;
    turn_count: number;
    mistake_id: number | null;
    messages: { id: number; role: string; content: string; created_at: string }[];
  } | null;
  teacher_messages: TeacherMessageItem[];
}

const QUICK_ASK_CHIPS = [
  '这道题第一步该怎么转化？',
  '我算出来了但不确定有没有漏掉边界条件',
  '这里为什么不能直接去分母 / 直接套均值不等式？',
];

const QUICK_NOTE_CHIPS = [
  '这一步等价变形还是没听懂，希望老师课上再讲讲',
  '边界端点开闭 / 分类讨论总是容易漏',
  '想知道考试大题标准书写步骤该怎么写',
];

export function StudentAssignmentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [assignment, setAssignment] = useState<AssignmentSummary | null>(null);
  const [questions, setQuestions] = useState<StudentQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // 每个题目独立的聊天输入 & 留言输入状态
  const [openChatQ, setOpenChatQ] = useState<number | null>(null);
  const [openMsgQ, setOpenMsgQ] = useState<number | null>(null);
  const [chatInputs, setChatInputs] = useState<Record<number, string>>({});
  const [noteInputs, setNoteInputs] = useState<Record<number, string>>({});
  const [anonFlags, setAnonFlags] = useState<Record<number, boolean>>({});
  const [busyQ, setBusyQ] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setErr('');
    try {
      const res = await api<{ assignment: AssignmentSummary; questions: StudentQuestion[] }>(
        `/student/assignments/${id}`,
      );
      setAssignment(res.assignment);
      setQuestions(res.questions);
      // 自动标记老师回复为已读
      const hasUnread = res.questions.some((q) =>
        q.teacher_messages.some((m) => (m.status === 'replied' || m.status === 'class_review') && !m.student_read_at),
      );
      if (hasUnread) {
        await api(`/student/assignments/${id}/message`, { method: 'PATCH', json: {} }).catch(() => undefined);
        await refresh();
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id, refresh]);

  useEffect(() => {
    void load();
  }, [load]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3500);
  };

  const triggerHelp = async (q: StudentQuestion, action: HelpActionType, message?: string) => {
    if (!id) return;
    setBusyQ(q.id);
    setErr('');
    try {
      const res = await api<{
        help_log_id: number;
        action_type: HelpActionType;
        hint?: string;
        answer?: string;
        solution?: string;
        mistake_id?: number;
        messages?: { id: number; role: string; content: string; created_at: string }[];
      }>(`/student/assignments/${id}/help`, {
        method: 'POST',
        json: { question_id: q.id, action, message },
      });

      setQuestions((prev) =>
        prev.map((item) => {
          if (item.id !== q.id) return item;
          const prevHelp = item.my_help;
          return {
            ...item,
            hint: res.hint ?? item.hint,
            answer: res.answer ?? item.answer,
            solution: res.solution ?? item.solution,
            unlocked_solution:
              item.unlocked_solution || action === 'full_solution' || action === 'mistake_saved',
            my_help: {
              id: res.help_log_id,
              action_type: res.action_type,
              channel: prevHelp?.channel || 'direct',
              turn_count: (prevHelp?.turn_count || 0) + (action === 'guided_chat' ? 1 : 0),
              mistake_id: res.mistake_id ?? prevHelp?.mistake_id ?? null,
              messages: res.messages ?? prevHelp?.messages ?? [],
            },
          };
        }),
      );

      if (action === 'guided_chat') {
        setChatInputs((prev) => ({ ...prev, [q.id]: '' }));
        setOpenChatQ(q.id);
      } else if (action === 'mistake_saved') {
        showToast(`已将${q.label}收入你的错题本，并同步到学习档案！`);
      } else if (action === 'hint') {
        showToast(`已展开${q.label}思路提示`);
      } else if (action === 'full_solution') {
        showToast(`已展开${q.label}完整解析`);
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusyQ(null);
    }
  };

  const sendTeacherMessage = async (q: StudentQuestion) => {
    if (!id) return;
    setBusyQ(q.id);
    setErr('');
    try {
      const res = await api<{ item: TeacherMessageItem }>(`/student/assignments/${id}/message`, {
        method: 'POST',
        json: {
          question_id: q.id,
          help_log_id: q.my_help?.id ?? null,
          student_note: noteInputs[q.id] || '',
          is_anonymous: Boolean(anonFlags[q.id]),
        },
      });
      setQuestions((prev) =>
        prev.map((item) =>
          item.id === q.id ? { ...item, teacher_messages: [res.item, ...item.teacher_messages] } : item,
        ),
      );
      setNoteInputs((prev) => ({ ...prev, [q.id]: '' }));
      setOpenMsgQ(null);
      showToast('已附带原题和 AI 对话记录留言给老师，老师回复后将在此显示！');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusyQ(null);
    }
  };

  if (loading) return <div className="container page loading">正在加载作业详情…</div>;
  if (!assignment) {
    return (
      <div className="container page">
        <div className="form-error">{err || '未找到该作业'}</div>
        <button className="btn btn-secondary" style={{ marginTop: 12 }} onClick={() => navigate('/assignments')}>
          返回班级作业
        </button>
      </div>
    );
  }

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <div className="row" style={{ marginBottom: 8 }}>
            <Link to="/assignments" className="caption">← 返回班级作业</Link>
            <span className="tp-tag">{assignment.class_name}</span>
            <span className="tp-tag tp-tag-soft">
              {assignment.ai_mode === 'guided' ? '苏格拉底引导模式（不直接剧透答案）' : '开放解析模式'}
            </span>
          </div>
          <h1 className="display-sm">{assignment.title}</h1>
          {assignment.description && <p className="muted">{assignment.description}</p>}
        </div>
      </div>

      {err && <div className="form-error" style={{ marginBottom: 16 }}>{err}</div>}
      {toast && <div className="tp-banner-ok" style={{ marginBottom: 16 }}>{toast}</div>}

      <div className="stack" style={{ gap: 20 }}>
        {questions.map((q) => {
          const isBusy = busyQ === q.id;
          const chatOpen = openChatQ === q.id;
          const msgOpen = openMsgQ === q.id;
          const messages = q.my_help?.messages || [];

          return (
            <article key={q.id} className="card tp-q-card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <div className="row" style={{ gap: 8 }}>
                  <strong className="title-sm">{q.label}</strong>
                  {q.kp_name && (
                    <span className="tp-tag tp-tag-soft">
                      {q.section_code} {q.section_name} · {q.kp_name}
                    </span>
                  )}
                  <span className="tp-tag">{DIFFICULTY_LABEL[q.difficulty] || '中等'}</span>
                </div>
                {q.my_help && (
                  <span className="tp-tag tp-tag-accent">
                    已记录：{HELP_ACTION_LABEL[q.my_help.action_type]}
                    {q.my_help.channel === 'auto_match' ? '（拍照自动关联）' : ''}
                  </span>
                )}
              </div>

              <div className="tp-stem">
                <MathText text={q.stem} />
                {q.has_image && (
                  <img src={`/api/student/assignments/${id}/image?question_id=${q.id}`}
                    alt={`${q.label} 原题图片`} loading="lazy" style={{ maxWidth: '100%' }} />
                )}
              </div>

              {/* 学生操作按钮组 */}
              <div className="row" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={isBusy}
                  onClick={() => setOpenChatQ(chatOpen ? null : q.id)}
                >
                  ✦ {messages.length > 0 ? `继续问 AI（${messages.length / 2} 轮）` : '问 AI 思路'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy}
                  onClick={() => void triggerHelp(q, 'hint')}
                >
                  {q.hint ? '思路提示已展开' : '看一步提示'}
                </button>
                {(assignment.allow_full_solution === 1 || assignment.ai_mode === 'open') && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isBusy}
                    onClick={() => void triggerHelp(q, 'full_solution')}
                  >
                    {q.unlocked_solution ? '已展开完整解析' : '查看完整解析'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy}
                  onClick={() => void triggerHelp(q, 'mistake_saved')}
                >
                  {q.my_help?.mistake_id ? '已收入错题本 ✓' : '标为不会 · 收入错题本'}
                </button>
                <button
                  type="button"
                  className="btn btn-text btn-sm"
                  disabled={isBusy}
                  onClick={() => setOpenMsgQ(msgOpen ? null : q.id)}
                >
                  还是没懂 · 留言给老师
                </button>
              </div>

              {/* 思路提示 */}
              {q.hint && (
                <div className="tp-subbox tp-hint-box">
                  <div className="caption" style={{ marginBottom: 4 }}>💡 思路启发</div>
                  <MathText text={q.hint} />
                </div>
              )}

              {/* 完整解析 */}
              {q.unlocked_solution && (q.answer || q.solution) && (
                <div className="tp-subbox tp-sol-box">
                  <div className="caption" style={{ marginBottom: 4 }}>📘 参考答案与解析</div>
                  {q.answer && (
                    <div style={{ marginBottom: 6 }}>
                      <strong>答案：</strong>
                      <MathText text={q.answer} />
                    </div>
                  )}
                  {q.solution && <MathText text={q.solution} />}
                  {q.my_help?.mistake_id && (
                    <div style={{ marginTop: 8 }}>
                      <Link to={`/mistakes/${q.my_help.mistake_id}`} className="caption">
                        前往错题本查看互动讲解与变式复习 →
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {/* 苏格拉底 AI 对话面板 */}
              {chatOpen && (
                <div className="tp-subbox tp-chat-box">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="caption">
                      ✦ 作业 AI 助教（{assignment.ai_mode === 'guided' ? '苏格拉底引导：只启发思路不剧透答案' : '完整讲解模式'}）
                    </span>
                    <button
                      type="button"
                      className="btn btn-text btn-sm"
                      onClick={() => setOpenMsgQ(q.id)}
                    >
                      AI 还是没讲明白？一键转给老师 →
                    </button>
                  </div>

                  {messages.length > 0 && (
                    <div className="tp-chat-list">
                      {messages.map((m) => (
                        <div key={m.id} className={`tp-chat-bubble ${m.role}`}>
                          <div className="caption" style={{ marginBottom: 3 }}>
                            {m.role === 'user' ? '我' : 'AI 助教'}
                          </div>
                          <MathText text={m.content} />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="row" style={{ gap: 6, margin: '8px 0' }}>
                    {QUICK_ASK_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="tp-chip"
                        disabled={isBusy}
                        onClick={() => void triggerHelp(q, 'guided_chat', chip)}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = (chatInputs[q.id] || '').trim();
                      if (!text) return;
                      void triggerHelp(q, 'guided_chat', text);
                    }}
                  >
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={chatInputs[q.id] || ''}
                      onChange={(e) => setChatInputs((p) => ({ ...p, [q.id]: e.target.value }))}
                      placeholder="说说你做到哪一步卡住了，或贴上你的思路…"
                      disabled={isBusy}
                    />
                    <button className="btn btn-primary btn-sm" disabled={isBusy}>
                      {isBusy ? '思考中…' : '发送'}
                    </button>
                  </form>
                </div>
              )}

              {/* AI 没问明白 -> 留言给老师表单 */}
              {msgOpen && (
                <div className="tp-subbox tp-msg-compose">
                  <div className="title-sm" style={{ marginBottom: 6 }}>
                    📩 留言给{assignment.teacher_name || '任课老师'}（自动附带原题与 AI 对话记录）
                  </div>
                  <div className="row" style={{ gap: 6, marginBottom: 8 }}>
                    {QUICK_NOTE_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="tp-chip"
                        onClick={() => setNoteInputs((p) => ({ ...p, [q.id]: chip }))}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={noteInputs[q.id] || ''}
                    onChange={(e) => setNoteInputs((p) => ({ ...p, [q.id]: e.target.value }))}
                    placeholder="补充说明你卡在哪一步（选填，留空也会把题号与和 AI 的对话一并转给老师）"
                  />
                  <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
                    <label className="row body-sm" style={{ cursor: 'pointer', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(anonFlags[q.id])}
                        onChange={(e) => setAnonFlags((p) => ({ ...p, [q.id]: e.target.checked }))}
                      />
                      <span>向老师匿名提问（回复仍会精准发给你）</span>
                    </label>
                    <div className="row">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpenMsgQ(null)}>
                        取消
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isBusy}
                        onClick={() => void sendTeacherMessage(q)}
                      >
                        {isBusy ? '发送中…' : '发送给老师'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 已发送的留言与老师回复展示 */}
              {q.teacher_messages.length > 0 && (
                <div className="stack" style={{ marginTop: 12, gap: 8 }}>
                  {q.teacher_messages.map((tm) => (
                    <div key={tm.id} className="tp-subbox tp-teacher-reply-box">
                      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                        <span className="caption">
                          我的留言{tm.is_anonymous ? '（匿名）' : ''} · {formatDate(tm.created_at)}
                        </span>
                        <span className={`tp-tag ${tm.status === 'open' ? 'tp-tag-soft' : 'tp-tag-ok'}`}>
                          {tm.status === 'open'
                            ? '待老师回复'
                            : tm.status === 'class_review'
                              ? '老师已加入课堂重点讲评'
                              : '老师已回复'}
                        </span>
                      </div>
                      <div className="body-sm" style={{ marginBottom: tm.teacher_reply ? 8 : 0 }}>
                        {tm.student_note}
                      </div>
                      {tm.teacher_reply && (
                        <div className="tp-reply-content">
                          <div className="caption" style={{ marginBottom: 4 }}>
                            👩‍🏫 {assignment.teacher_name || '老师'}回复：
                          </div>
                          <MathText text={tm.teacher_reply} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
