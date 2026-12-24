import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  api,
  formatDate,
  SOURCE_FORMAT_LABEL,
  type AssignmentSummary,
  type Classroom,
} from '../api';

interface KpTile {
  kp_id: number;
  section_code: string;
  section_name: string;
  name: string;
  helped_students: number;
  help_events: number;
  deep_events: number;
  learning_n: number;
  consolidating_n: number;
  mastered_n: number;
  weakness_score: number;
}

interface ClassOverview {
  class_info: Classroom;
  student_count: number;
  open_messages: number;
  students: { id: number; username: string; nickname: string; joined_at: string; total_helps: number; open_messages: number }[];
  assignments: AssignmentSummary[];
  top_weak_kps: { kp_id: number; chapter: string; section_code: string; name: string; helped_students: number; learning_n: number; weakness_score: number }[];
  chapters: { chapter: string; items: KpTile[] }[];
}

export function TeacherDashboardPage() {
  const navigate = useNavigate();
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [activeClassId, setActiveClassId] = useState<number | null>(null);
  const [overview, setOverview] = useState<ClassOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [generating, setGenerating] = useState(false);

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<{ items: Classroom[] }>('/classes');
      setClasses(res.items);
      if (res.items.length > 0) {
        setActiveClassId((prev) => prev ?? res.items[0].id);
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (!activeClassId) {
      setOverview(null);
      return;
    }
    let cancelled = false;
    api<ClassOverview>(`/classes/${activeClassId}/overview`)
      .then((res) => {
        if (!cancelled) setOverview(res);
      })
      .catch((e) => {
        if (!cancelled) setErr((e as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, [activeClassId]);

  const quickGenerateFromClass = async () => {
    if (!overview) return;
    setGenerating(true);
    try {
      const kpIds = overview.top_weak_kps.slice(0, 5).map((k) => k.kp_id);
      const res = await api<{ id: number }>('/teacher/exams/generate', {
        method: 'POST',
        json: {
          class_id: overview.class_info.id,
          kp_ids: kpIds,
          question_count: Math.min(6, Math.max(4, kpIds.length || 5)),
          difficulty: 'balanced',
          title: `${overview.class_info.name} · 沪教版高频薄弱点补漏小测`,
        },
      });
      navigate(`/teacher/exams/${res.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  if (loading) return <div className="container page loading">正在加载教师教学看板…</div>;

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">教师工作台 · 作业透明诊断</p>
          <h1 className="display-md">班级学情与薄弱点总览</h1>
          <p className="muted">
            实时汇总班级作业查题热度、学生留言与沪教版 30 知识点掌握分布，课前 5 分钟锁定讲评重点。
          </p>
        </div>
        <div className="row">
          <Link to="/teacher/assignments/new" className="btn btn-primary">
            + 导入 / 发布新作业
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={generating || !overview}
            onClick={() => void quickGenerateFromClass()}
          >
            {generating ? '正在命制…' : '✦ 按班级薄弱点一键出卷'}
          </button>
        </div>
      </div>

      {err && <div className="form-error" style={{ marginBottom: 16 }}>{err}</div>}

      {classes.length === 0 ? (
        <div className="card tp-empty">
          <h3 className="title-md">还没有创建班级</h3>
          <p className="muted">先创建一个教学班并把 6 位邀请码发给学生，即可发布作业并追踪真实查题薄弱点。</p>
          <Link to="/teacher/classes" className="btn btn-primary" style={{ marginTop: 12 }}>
            前往创建班级
          </Link>
        </div>
      ) : (
        <>
          <div className="row" style={{ marginBottom: 20 }}>
            {classes.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`btn btn-sm ${activeClassId === c.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveClassId(c.id)}
              >
                {c.name}（邀请码 {c.invite_code} · {c.student_count ?? 0} 人）
              </button>
            ))}
          </div>

          {overview && (
            <>
              <div className="tp-kpi-grid">
                <div className="tp-kpi-card">
                  <div className="caption">班级人数</div>
                  <div className="tp-kpi-val">{overview.student_count}</div>
                  <div className="caption">邀请码：{overview.class_info.invite_code}</div>
                </div>
                <div className="tp-kpi-card">
                  <div className="caption">已发布作业</div>
                  <div className="tp-kpi-val">{overview.assignments.length}</div>
                  <div className="caption">支持 Word / PDF / 拍照导入</div>
                </div>
                <div className="tp-kpi-card">
                  <div className="caption">待处理学生留言</div>
                  <div className="tp-kpi-val" style={{ color: overview.open_messages > 0 ? 'var(--text-error)' : undefined }}>
                    {overview.open_messages}
                  </div>
                  <Link to="/teacher/messages" className="caption">
                    进入答疑留言箱 →
                  </Link>
                </div>
                <div className="tp-kpi-card">
                  <div className="caption">全班最薄弱知识点</div>
                  <div className="title-sm" style={{ marginTop: 10 }}>
                    {overview.top_weak_kps[0]
                      ? `${overview.top_weak_kps[0].section_code} ${overview.top_weak_kps[0].name}`
                      : '暂无薄弱记录'}
                  </div>
                  {overview.top_weak_kps[0] && (
                    <div className="caption" style={{ marginTop: 4 }}>
                      薄弱指数 {overview.top_weak_kps[0].weakness_score} · {overview.top_weak_kps[0].helped_students} 人求助
                    </div>
                  )}
                </div>
              </div>

              {/* 近期作业列表 */}
              <section style={{ marginBottom: 36 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
                  <h2 className="title-lg">近期已发布作业（点进查看每题查题热力与共性错因）</h2>
                  <Link to="/teacher/assignments/new" className="caption">
                    + 发布作业
                  </Link>
                </div>
                {overview.assignments.length === 0 ? (
                  <div className="card tp-empty">
                    <p className="muted">本班还没有发布作业，点击右上角导入 Word / PDF / 图片快速发布。</p>
                  </div>
                ) : (
                  <div className="tp-card-grid">
                    {overview.assignments.map((a) => (
                      <div key={a.id} className="card tp-assign-card">
                        <div className="row" style={{ justifyContent: 'space-between' }}>
                          <span className="tp-tag">{SOURCE_FORMAT_LABEL[a.source_format] || '作业'}</span>
                          <span className="tp-tag tp-tag-soft">
                            {a.ai_mode === 'guided' ? '苏格拉底引导' : '开放解析'}
                          </span>
                        </div>
                        <h3 className="title-md" style={{ marginTop: 10 }}>{a.title}</h3>
                        <div className="tp-meta-row">
                          <span>{a.question_count} 题</span>
                          <span>
                            <strong>{a.helped_students ?? 0}</strong>/{overview.student_count} 人触发求助
                          </span>
                          <span>共 {a.help_events ?? 0} 次查题</span>
                          <span>{formatDate(a.created_at)}</span>
                        </div>
                        <div className="row" style={{ marginTop: 14 }}>
                          <Link to={`/teacher/assignments/${a.id}`} className="btn btn-primary btn-sm">
                            查看学情统计
                          </Link>
                          <Link to={`/teacher/exams?source=${a.id}`} className="btn btn-secondary btn-sm">
                            针对薄弱点出卷
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 沪教版 30 知识点班级薄弱图谱 */}
              <section>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
                  <div>
                    <h2 className="title-lg">沪教版《必修第一册》班级知识点薄弱图谱</h2>
                    <p className="caption" style={{ marginTop: 4 }}>
                      综合班级作业查题热度与学生四态掌握度聚合统计（红色为高频卡壳点，建议优先讲评或一键出卷）
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={generating}
                    onClick={() => void quickGenerateFromClass()}
                  >
                    ✦ 针对 Top 薄弱点一键出卷
                  </button>
                </div>

                <div className="stack" style={{ gap: 20 }}>
                  {overview.chapters.map((ch) => (
                    <div key={ch.chapter}>
                      <h3 className="title-sm" style={{ marginBottom: 10 }}>{ch.chapter}</h3>
                      <div className="tp-kp-grid">
                        {ch.items.map((kp) => {
                          const cls = kp.weakness_score >= 55 ? 'hot' : kp.weakness_score >= 25 ? 'warm' : '';
                          return (
                            <div key={kp.kp_id} className={`tp-kp-tile ${cls}`}>
                              <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                                <span className="caption">{kp.section_code} {kp.section_name}</span>
                                <span className={`tp-tag ${kp.weakness_score >= 55 ? 'tp-tag-alert' : 'tp-tag-soft'}`}>
                                  薄弱度 {kp.weakness_score}
                                </span>
                              </div>
                              <div className="body-sm" style={{ color: 'var(--ink)', fontWeight: 500 }}>
                                {kp.name}
                              </div>
                              <div className="tp-heat-bar">
                                <span style={{ width: `${kp.weakness_score}%` }} />
                              </div>
                              <div className="caption">
                                作业求助 {kp.helped_students} 人 · 学习中 {kp.learning_n} · 已掌握 {kp.mastered_n}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function TeacherClassesPage() {
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [overview, setOverview] = useState<ClassOverview | null>(null);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState('高一');
  const [subject, setSubject] = useState('数学（沪教版·必修第一册）');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [okMsg, setOkMsg] = useState('');

  const load = useCallback(async () => {
    const res = await api<{ items: Classroom[] }>('/classes');
    setClasses(res.items);
    if (res.items.length > 0) setSelectedId((p) => p ?? res.items[0].id);
  }, []);

  useEffect(() => {
    void load().catch((e) => setErr((e as Error).message));
  }, [load]);

  useEffect(() => {
    if (!selectedId) return;
    api<ClassOverview>(`/classes/${selectedId}/overview`)
      .then(setOverview)
      .catch((e) => setErr((e as Error).message));
  }, [selectedId]);

  const createClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setErr('');
    setOkMsg('');
    try {
      const res = await api<{ item: Classroom }>('/classes', {
        method: 'POST',
        json: { name: name.trim(), grade: grade.trim(), subject: subject.trim() },
      });
      setName('');
      setOkMsg(`已创建班级「${res.item.name}」，邀请码：${res.item.invite_code}`);
      await load();
      setSelectedId(res.item.id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">班级管理与学生名册</p>
          <h1 className="display-md">我的教学班</h1>
          <p className="muted">学生输入 6 位班级邀请码即可加入，自动同步教师发布的全部作业与补漏卷。</p>
        </div>
      </div>

      {err && <div className="form-error" style={{ marginBottom: 16 }}>{err}</div>}
      {okMsg && <div className="tp-banner-ok" style={{ marginBottom: 16 }}>{okMsg}</div>}

      <form className="card row" style={{ marginBottom: 24, padding: 20 }} onSubmit={createClass}>
        <input
          className="input"
          style={{ flex: '1 1 200px' }}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="新班级名称，例如：高一(4)班"
          required
        />
        <input
          className="input"
          style={{ width: 110 }}
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          placeholder="年级"
        />
        <input
          className="input"
          style={{ flex: '1 1 220px' }}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="学科教材"
        />
        <button className="btn btn-primary" disabled={busy}>
          {busy ? '创建中…' : '+ 创建班级'}
        </button>
      </form>

      <div className="tp-card-grid" style={{ marginBottom: 28 }}>
        {classes.map((c) => (
          <div
            key={c.id}
            className="card"
            style={{
              cursor: 'pointer',
              borderColor: selectedId === c.id ? 'var(--primary)' : undefined,
            }}
            onClick={() => setSelectedId(c.id)}
          >
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong className="title-md">{c.name}</strong>
              <span className="tp-tag tp-tag-accent">邀请码：{c.invite_code}</span>
            </div>
            <p className="body-sm muted" style={{ margin: '6px 0 0' }}>{c.grade} · {c.subject}</p>
            <div className="tp-meta-row">
              <span>学生 {c.student_count ?? 0} 人</span>
              <span>作业 {c.assignment_count ?? 0} 份</span>
              <span>待复留言 {c.open_messages ?? 0}</span>
            </div>
          </div>
        ))}
      </div>

      {overview && (
        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 className="title-md">{overview.class_info.name} 学生名册（{overview.students.length} 人）</h2>
            <span className="caption">学生注册或在「班级作业」页输入邀请码 {overview.class_info.invite_code} 即可入班</span>
          </div>
          {overview.students.length === 0 ? (
            <p className="muted body-sm">暂无学生加入本班。</p>
          ) : (
            <div className="tp-matrix-wrap">
              <table className="tp-matrix">
                <thead>
                  <tr>
                    <th>学生姓名</th>
                    <th>用户名</th>
                    <th>累计作业求助次数</th>
                    <th>未回复留言</th>
                    <th>加入时间</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.students.map((s) => (
                    <tr key={s.id}>
                      <td><strong>{s.nickname}</strong></td>
                      <td className="muted">{s.username}</td>
                      <td>{s.total_helps}</td>
                      <td>
                        {s.open_messages > 0 ? (
                          <span className="tp-tag tp-tag-alert">{s.open_messages} 条待复</span>
                        ) : (
                          <span className="muted">0</span>
                        )}
                      </td>
                      <td className="muted">{formatDate(s.joined_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
