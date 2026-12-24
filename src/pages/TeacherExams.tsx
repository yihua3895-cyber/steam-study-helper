import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  api,
  DIFFICULTY_LABEL,
  formatDate,
  type AssignmentSummary,
  type Classroom,
  type Difficulty,
  type GeneratedExam,
  type GeneratedExamQuestion,
  type KnowledgePoint,
} from '../api';
import { MathText } from '../components/MathText';

export function TeacherExamsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialSource = Number(searchParams.get('source')) || 0;

  const [classes, setClasses] = useState<Classroom[]>([]);
  const [assignments, setAssignments] = useState<AssignmentSummary[]>([]);
  const [kps, setKps] = useState<KnowledgePoint[]>([]);
  const [exams, setExams] = useState<GeneratedExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // 出卷配置
  const [genMode, setGenMode] = useState<'assignment' | 'kps'>(initialSource ? 'assignment' : 'assignment');
  const [classId, setClassId] = useState<number>(0);
  const [sourceAssignmentId, setSourceAssignmentId] = useState<number>(initialSource);
  const [selectedKpIds, setSelectedKpIds] = useState<number[]>([14, 5, 9, 3]);
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState<'basic' | 'balanced' | 'challenge'>('balanced');
  const [includeOriginal, setIncludeOriginal] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const [clsRes, assignRes, kpRes, examRes] = await Promise.all([
        api<{ items: Classroom[] }>('/classes'),
        api<{ items: AssignmentSummary[] }>('/teacher/assignments'),
        api<{ items: KnowledgePoint[] }>('/knowledge-points'),
        api<{ items: GeneratedExam[] }>('/teacher/exams'),
      ]);
      setClasses(clsRes.items);
      if (clsRes.items[0]) setClassId((p) => p || clsRes.items[0].id);
      setAssignments(assignRes.items);
      if (assignRes.items[0] && !initialSource) setSourceAssignmentId((p) => p || assignRes.items[0].id);
      setKps(kpRes.items);
      setExams(examRes.items);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [initialSource]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleKp = (kpId: number) => {
    setSelectedKpIds((prev) => (prev.includes(kpId) ? prev.filter((id) => id !== kpId) : [...prev, kpId]));
  };

  const generate = async () => {
    setGenerating(true);
    setErr('');
    try {
      const payload =
        genMode === 'assignment'
          ? {
              source_assignment_id: sourceAssignmentId || null,
              question_count: questionCount,
              difficulty,
              include_original: includeOriginal,
              title: customTitle.trim() || undefined,
            }
          : {
              class_id: classId || null,
              kp_ids: selectedKpIds,
              question_count: questionCount,
              difficulty,
              include_original: false,
              title: customTitle.trim() || undefined,
            };
      const res = await api<{ id: number }>('/teacher/exams/generate', {
        method: 'POST',
        json: payload,
      });
      navigate(`/teacher/exams/${res.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">精准补漏 · 沪教版防超纲命题</p>
          <h1 className="display-md">一键智能出卷</h1>
          <p className="muted">
            基于作业高频查题薄弱点或自定义沪教版知识点一键命制巩固小测卷；支持单题换题、学生卷/教师解析卷切换、A4 打印导出 PDF 与一键发布为补漏作业。
          </p>
        </div>
      </div>

      {err && <div className="form-error" style={{ marginBottom: 16 }}>{err}</div>}

      {/* 出卷配置卡片 */}
      <section className="card" style={{ marginBottom: 32 }}>
        <div className="tabs" style={{ marginBottom: 18 }}>
          <button
            className={`tab${genMode === 'assignment' ? ' active' : ''}`}
            onClick={() => setGenMode('assignment')}
          >
            🎯 针对某次作业薄弱点一键出卷（推荐）
          </button>
          <button className={`tab${genMode === 'kps' ? ' active' : ''}`} onClick={() => setGenMode('kps')}>
            📚 按沪教版知识点自定义组卷
          </button>
        </div>

        <div className="tp-card-grid">
          {genMode === 'assignment' ? (
            <div className="field">
              <label>选择源作业（自动抓取求助率 Top 薄弱点）</label>
              <select
                className="input"
                value={sourceAssignmentId}
                onChange={(e) => setSourceAssignmentId(Number(e.target.value))}
              >
                {assignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}（{a.class_name} · {a.helped_students ?? 0} 人求助）
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="field">
              <label>目标班级</label>
              <select className="input" value={classId} onChange={(e) => setClassId(Number(e.target.value))}>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="field">
            <label>题量（随堂小测 / 周末巩固）</label>
            <select className="input" value={questionCount} onChange={(e) => setQuestionCount(Number(e.target.value))}>
              <option value={4}>4 题（10 分钟随堂小测）</option>
              <option value={5}>5 题（15 分钟精准补漏）</option>
              <option value={6}>6 题（20 分钟专项测验）</option>
              <option value={8}>8 题（35 分钟周末巩固卷）</option>
            </select>
          </div>

          <div className="field">
            <label>难度梯度</label>
            <select
              className="input"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'basic' | 'balanced' | 'challenge')}
            >
              <option value="basic">基础巩固为主</option>
              <option value="balanced">基础 + 中等 + 进阶均衡</option>
              <option value="challenge">进阶拔高为主</option>
            </select>
          </div>

          <div className="field">
            <label>自定义试卷标题（选填）</label>
            <input
              className="input"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="留空则自动按薄弱点命名"
            />
          </div>
        </div>

        {genMode === 'assignment' && (
          <label className="row body-sm" style={{ marginTop: 14, cursor: 'pointer', gap: 6 }}>
            <input
              type="checkbox"
              checked={includeOriginal}
              onChange={(e) => setIncludeOriginal(e.target.checked)}
            />
            <span>保留 1 道本次作业最高频原题复测（其余全部命制同考点新变式）</span>
          </label>
        )}

        {genMode === 'kps' && (
          <div style={{ marginTop: 16 }}>
            <div className="caption" style={{ marginBottom: 8 }}>
              已选 {selectedKpIds.length} 个沪教版《必修第一册》知识点：
            </div>
            <div className="row" style={{ gap: 6, maxHeight: 200, overflowY: 'auto' }}>
              {kps.map((k) => {
                const picked = selectedKpIds.includes(k.id);
                return (
                  <button
                    key={k.id}
                    type="button"
                    className={`tp-chip${picked ? ' active' : ''}`}
                    style={
                      picked
                        ? { background: 'var(--primary)', color: 'var(--on-primary)', borderColor: 'var(--primary)' }
                        : undefined
                    }
                    onClick={() => toggleKp(k.id)}
                  >
                    {k.section_code} {k.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={generating || (genMode === 'assignment' && !assignments.some(a => a.id === sourceAssignmentId)) || (genMode === 'kps' && selectedKpIds.length === 0)}
            onClick={() => void generate()}
          >
            {generating ? '正在结合沪教版防超纲约束命制试卷…' : '✦ 一键生成试卷'}
          </button>
        </div>
      </section>

      {/* 已生成试卷列表 */}
      <section>
        <h2 className="title-lg" style={{ marginBottom: 14 }}>历史已生成试卷</h2>
        {loading ? (
          <div className="loading">加载中…</div>
        ) : exams.length === 0 ? (
          <div className="card tp-empty">
            <p className="muted">还没有生成过试卷，在上方点「一键生成试卷」即可体验。</p>
          </div>
        ) : (
          <div className="tp-card-grid">
            {exams.map((ex) => (
              <Link key={ex.id} to={`/teacher/exams/${ex.id}`} className="card tp-assign-card">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="tp-tag">{ex.class_name || '通用班级'}</span>
                  {ex.published_assignment_id ? (
                    <span className="tp-tag tp-tag-ok">已发布为补漏作业</span>
                  ) : (
                    <span className="tp-tag tp-tag-soft">草稿 / 可打印</span>
                  )}
                </div>
                <h3 className="title-md" style={{ marginTop: 10 }}>{ex.title}</h3>
                {ex.subtitle && <p className="caption" style={{ marginTop: 4 }}>{ex.subtitle}</p>}
                <div className="tp-meta-row">
                  <span>共 {ex.question_count ?? 0} 题</span>
                  <span>{formatDate(ex.created_at)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function TeacherExamDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [exam, setExam] = useState<GeneratedExam | null>(null);
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [publishClassId, setPublishClassId] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'student' | 'teacher'>('teacher');
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [questions, setQuestions] = useState<GeneratedExamQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySeq, setBusySeq] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setErr('');
    try {
      const [examRes, clsRes] = await Promise.all([
        api<{ item: GeneratedExam }>(`/teacher/exams/${id}`),
        api<{ items: Classroom[] }>('/classes'),
      ]);
      setExam(examRes.item);
      setTitle(examRes.item.title);
      setSubtitle(examRes.item.subtitle || '');
      setQuestions(examRes.item.questions || []);
      setClasses(clsRes.items);
      setPublishClassId(examRes.item.class_id || clsRes.items[0]?.id || 0);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const regenerateOne = async (seqNo: number) => {
    if (!id) return;
    setBusySeq(seqNo);
    setErr('');
    try {
      const res = await api<{ questions: GeneratedExamQuestion[]; used_ai: boolean }>(
        `/teacher/exams/${id}/regenerate`,
        { method: 'POST', json: { seq_no: seqNo } },
      );
      setQuestions(res.questions);
      setToast(`第 ${seqNo} 题已换题成功（${res.used_ai ? 'AI 新变式' : '题库替换'}）`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusySeq(null);
    }
  };

  const saveEdits = async () => {
    if (!id) return;
    setSaving(true);
    setErr('');
    try {
      const res = await api<{ item: GeneratedExam }>(`/teacher/exams/${id}`, {
        method: 'PATCH',
        json: { title, subtitle, questions },
      });
      setExam(res.item);
      setTitle(res.item.title);
      setSubtitle(res.item.subtitle || '');
      setQuestions(res.item.questions || []);
      setEditing(false);
      setToast('试卷修改已保存');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const moveQuestion = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= questions.length) return;
    const copy = [...questions];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    setQuestions(copy.map((q, i) => ({ ...q, seq_no: i + 1 })));
  };

  const deleteQuestion = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx).map((q, i) => ({ ...q, seq_no: i + 1 })));
  };

  const publishAsAssignment = async () => {
    if (!id || !publishClassId) return;
    setPublishing(true);
    setErr('');
    try {
      const res = await api<{ assignment_id: number }>(`/teacher/exams/${id}/publish`, {
        method: 'POST',
        json: { class_id: publishClassId, ai_mode: 'guided', allow_full_solution: true },
      });
      navigate(`/teacher/assignments/${res.assignment_id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setPublishing(false);
    }
  };

  if (loading) return <div className="container page loading">正在加载试卷…</div>;
  if (!exam) return <div className="container page form-error">{err || '未找到试卷'}</div>;

  return (
    <div className="container page">
      {/* 顶部工具栏（打印时自动隐藏） */}
      <div className="no-print" style={{ marginBottom: 24 }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <Link to="/teacher/exams" className="caption">← 返回一键出卷</Link>
          <div className="row">
            <div className="tabs" style={{ marginBottom: 0 }}>
              <button
                className={`tab${viewMode === 'student' ? ' active' : ''}`}
                onClick={() => setViewMode('student')}
              >
                学生卷（留答题空位）
              </button>
              <button
                className={`tab${viewMode === 'teacher' ? ' active' : ''}`}
                onClick={() => setViewMode('teacher')}
              >
                教师解析卷（含答案与命题意图）
              </button>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => (editing ? void saveEdits() : setEditing(true))}
              disabled={saving || publishing || busySeq !== null}
            >
              {editing ? (saving ? '保存中…' : '💾 保存修改') : '✏ 编辑微调'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={editing || busySeq !== null} onClick={() => window.print()}>
              🖨 打印 / 导出 PDF
            </button>
          </div>
        </div>

        {/* 一键发布为补漏作业栏 */}
        <div className="card row" style={{ justifyContent: 'space-between', padding: '12px 16px' }}>
          <div className="body-sm">
            <strong>教学闭环：</strong>可将这份补漏卷直接发布给班级作为下一次测验作业，继续追踪巩固效果。
          </div>
          <div className="row">
            <select
              className="input"
              style={{ width: 160, height: 36 }}
              value={publishClassId}
              onChange={(e) => setPublishClassId(Number(e.target.value))}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={editing || busySeq !== null || publishing || !publishClassId}
              onClick={() => void publishAsAssignment()}
            >
              {publishing ? '发布中…' : '🚀 一键发布为班级作业'}
            </button>
          </div>
        </div>

        {err && <div className="form-error" style={{ marginTop: 12 }}>{err}</div>}
        {toast && <div className="tp-banner-ok" style={{ marginTop: 12 }}>{toast}</div>}
      </div>

      {/* A4 纸张试卷排版主体 */}
      <article className="tp-exam-sheet">
        <header className="tp-exam-header">
          {editing ? (
            <div className="stack" style={{ gap: 8 }}>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
              <input className="input" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
            </div>
          ) : (
            <>
              <h1 className="display-sm" style={{ marginBottom: 6 }}>{title}</h1>
              {subtitle && <p className="caption" style={{ margin: 0 }}>{subtitle}</p>}
            </>
          )}
          <div className="tp-exam-meta-line">
            <span>班级：____________</span>
            <span>姓名：____________</span>
            <span>学号：________</span>
            <span>
              {viewMode === 'student' ? '【学生用卷】' : '【教师解析卷】'} · 共 {questions.length} 题
            </span>
          </div>
        </header>

        <div>
          {questions.map((q, idx) => (
            <section key={q.seq_no} className="tp-exam-q">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <div className="row" style={{ gap: 8 }}>
                  <strong>第 {q.seq_no} 题</strong>
                  {viewMode === 'teacher' && (
                    <>
                      <span className="tp-tag tp-tag-soft">{q.kp_label}</span>
                      <span className="tp-tag">{DIFFICULTY_LABEL[q.difficulty] || '中等'}</span>
                    </>
                  )}
                </div>
                <div className="row no-print" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={editing || publishing || busySeq !== null}
                    onClick={() => void regenerateOne(q.seq_no)}
                  >
                    {busySeq === q.seq_no ? '换题中…' : '🔄 换一题'}
                  </button>
                  {editing && (
                    <>
                      <button type="button" className="btn btn-text btn-sm" onClick={() => moveQuestion(idx, -1)}>
                        上移
                      </button>
                      <button type="button" className="btn btn-text btn-sm" onClick={() => moveQuestion(idx, 1)}>
                        下移
                      </button>
                      <button type="button" className="btn btn-text btn-sm" onClick={() => deleteQuestion(idx)}>
                        删除
                      </button>
                    </>
                  )}
                </div>
              </div>

              {viewMode === 'teacher' && q.intent_note && (
                <div className="caption" style={{ color: 'var(--text-primary-accent)', marginBottom: 6 }}>
                  🎯 命题意图：{q.intent_note}
                </div>
              )}

              {editing ? (
                <div className="stack" style={{ gap: 8 }}>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={q.stem}
                    onChange={(e) =>
                      setQuestions((prev) => prev.map((it, i) => (i === idx ? { ...it, stem: e.target.value } : it)))
                    }
                  />
                  <div className="row">
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={q.answer}
                      onChange={(e) =>
                        setQuestions((prev) => prev.map((it, i) => (i === idx ? { ...it, answer: e.target.value } : it)))
                      }
                      placeholder="参考答案"
                    />
                    <select
                      className="input"
                      style={{ width: 100 }}
                      value={q.difficulty}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, difficulty: e.target.value as Difficulty } : it)),
                        )
                      }
                    >
                      <option value="basic">基础</option>
                      <option value="medium">中等</option>
                      <option value="hard">进阶</option>
                    </select>
                  </div>
                  <textarea
                    className="textarea"
                    rows={2}
                    value={q.solution}
                    onChange={(e) =>
                      setQuestions((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, solution: e.target.value } : it)),
                      )
                    }
                    placeholder="标准解析"
                  />
                </div>
              ) : (
                <div className="tp-stem">
                  <MathText text={q.stem} />
                </div>
              )}

              {viewMode === 'student' ? (
                <div className="tp-answer-space" />
              ) : (
                !editing && (
                  <div className="tp-subbox tp-sol-box" style={{ marginTop: 10 }}>
                    {q.answer && (
                      <div style={{ marginBottom: 4 }}>
                        <strong>【答案】</strong>
                        <MathText text={q.answer} />
                      </div>
                    )}
                    <div>
                      <strong>【解析】</strong>
                      <MathText text={q.solution || '见课堂板书'} />
                    </div>
                  </div>
                )
              )}
            </section>
          ))}
        </div>
      </article>
    </div>
  );
}
