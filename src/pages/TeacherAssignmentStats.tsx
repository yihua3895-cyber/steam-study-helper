import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  formatDate,
  HELP_ACTION_LABEL,
  SOURCE_FORMAT_LABEL,
  type AssignmentSummary,
  type HelpActionType,
  type HelpChannel,
  type TeacherMessageItem,
} from '../api';
import { MathText } from '../components/MathText';

interface StudentDetailItem {
  student_id: number;
  student_name: string;
  action_type: HelpActionType;
  channel: HelpChannel;
  turn_count: number;
  summary: string;
  messages: { role: string; content: string; created_at: string }[];
}

interface QuestionStat {
  id: number;
  seq_no: number;
  label: string;
  stem: string;
  kp_id: number | null;
  section_code: string | null;
  section_name: string | null;
  kp_name: string | null;
  helped_students: number;
  help_rate: number;
  avg_turns: number;
  depth_counts: Record<HelpActionType, number>;
  auto_match_count: number;
  open_message_count: number;
  class_review_marked: boolean;
  insight: {
    headline?: string;
    clusters?: { pattern: string; ratio: string; count: number }[];
    textbook_tip?: string;
  } | null;
  student_details: StudentDetailItem[];
}

interface MatrixRow {
  student_id: number;
  student_name: string;
  helped_count: number;
  deep_count: number;
  needs_attention: boolean;
  cells: {
    question_id: number;
    label: string;
    action_type: HelpActionType | null;
    channel: HelpChannel | null;
    turn_count: number;
    summary: string;
    messages: { role: string; content: string; created_at: string }[];
  }[];
}

interface AssignmentStatsResponse {
  assignment: AssignmentSummary & { invite_code?: string };
  summary: {
    total_students: number;
    helped_students: number;
    total_questions: number;
    high_heat_questions: number;
    auto_match_logs: number;
    open_messages: number;
    top_weak_kp: { kp_id: number | null; name: string; section_code: string; help_rate: number } | null;
  };
  questions: QuestionStat[];
  heat_ranking: QuestionStat[];
  student_matrix: MatrixRow[];
  overall_insight: {
    headline?: string;
    teaching_focus?: string[];
    suggested_actions?: string[];
    updated_at?: string;
  } | null;
  messages: TeacherMessageItem[];
}

export function TeacherAssignmentStatsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<AssignmentStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [expandedQ, setExpandedQ] = useState<number | null>(null);
  const [selectedCell, setSelectedCell] = useState<{
    student_name: string;
    label: string;
    action_type: HelpActionType;
    channel: HelpChannel | null;
    turn_count: number;
    summary: string;
    messages: { role: string; content: string; created_at: string }[];
  } | null>(null);
  const [busyInsight, setBusyInsight] = useState<string | null>(null);
  const [generatingExam, setGeneratingExam] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setErr('');
    try {
      const res = await api<AssignmentStatsResponse>(`/teacher/assignments/${id}`);
      setData(res);
      if (res.heat_ranking[0]) setExpandedQ((prev) => prev ?? res.heat_ranking[0].id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const refreshInsight = async (questionId?: number) => {
    if (!id) return;
    const key = questionId ? `q-${questionId}` : 'overall';
    setBusyInsight(key);
    setErr('');
    try {
      await api(`/teacher/assignments/${id}/insights`, {
        method: 'POST',
        json: { question_id: questionId ?? null },
      });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusyInsight(null);
    }
  };

  const generateWeaknessExam = async () => {
    if (!data) return;
    setGeneratingExam(true);
    setErr('');
    try {
      const res = await api<{ id: number }>('/teacher/exams/generate', {
        method: 'POST',
        json: {
          class_id: data.assignment.class_id,
          source_assignment_id: data.assignment.id,
          question_count: Math.min(6, Math.max(4, data.questions.length)),
          difficulty: 'balanced',
          include_original: false,
        },
      });
      navigate(`/teacher/exams/${res.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setGeneratingExam(false);
    }
  };

  if (loading) return <div className="container page loading">正在聚合本次作业学情统计…</div>;
  if (!data) {
    return (
      <div className="container page">
        <div className="form-error">{err || '未找到该作业'}</div>
      </div>
    );
  }

  const { assignment, summary, heat_ranking, student_matrix, overall_insight } = data;
  const totalStu = Math.max(1, summary.total_students);

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <div className="row" style={{ marginBottom: 8 }}>
            <Link to="/teacher" className="caption">← 返回教学看板</Link>
            <span className="tp-tag">{assignment.class_name}</span>
            <span className="tp-tag tp-tag-soft">{SOURCE_FORMAT_LABEL[assignment.source_format]}</span>
            <span className="tp-tag tp-tag-soft">
              {assignment.ai_mode === 'guided' ? '苏格拉底引导模式' : '开放解析模式'}
            </span>
          </div>
          <h1 className="display-sm">{assignment.title}</h1>
          <p className="caption" style={{ marginTop: 6 }}>
            发布于 {formatDate(assignment.created_at)}
            {assignment.source_filename ? ` · 来源文件：${assignment.source_filename}` : ''}
          </p>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busyInsight === 'overall'}
            onClick={() => void refreshInsight()}
          >
            {busyInsight === 'overall' ? 'AI 分析中…' : '🔄 刷新 AI 讲评诊断'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={generatingExam}
            onClick={() => void generateWeaknessExam()}
          >
            {generatingExam ? '正在命制补漏卷…' : '✦ 针对本次薄弱点一键出卷'}
          </button>
        </div>
      </div>

      {err && <div className="form-error" style={{ marginBottom: 16 }}>{err}</div>}

      {/* KPI 总览 */}
      <div className="tp-kpi-grid">
        <div className="tp-kpi-card">
          <div className="caption">触发求助学生</div>
          <div className="tp-kpi-val">
            {summary.helped_students} <span className="body-sm muted">/ {summary.total_students} 人</span>
          </div>
          <div className="caption">含 {summary.auto_match_logs} 条拍照自动撞库归因</div>
        </div>
        <div className="tp-kpi-card">
          <div className="caption">高频卡壳题（求助 ≥ 40%）</div>
          <div className="tp-kpi-val" style={{ color: summary.high_heat_questions > 0 ? 'var(--text-primary-accent)' : undefined }}>
            {summary.high_heat_questions} <span className="body-sm muted">/ {summary.total_questions} 题</span>
          </div>
          <div className="caption">建议课堂优先讲评</div>
        </div>
        <div className="tp-kpi-card">
          <div className="caption">最高频卡点</div>
          <div className="title-sm" style={{ marginTop: 10 }}>
            {summary.top_weak_kp ? `${summary.top_weak_kp.section_code} ${summary.top_weak_kp.name}` : '暂无'}
          </div>
          {summary.top_weak_kp && <div className="caption" style={{ marginTop: 4 }}>求助率 {summary.top_weak_kp.help_rate}%</div>}
        </div>
        <div className="tp-kpi-card">
          <div className="caption">本题作业未复留言</div>
          <div className="tp-kpi-val" style={{ color: summary.open_messages > 0 ? 'var(--text-error)' : undefined }}>
            {summary.open_messages}
          </div>
          <Link to="/teacher/messages" className="caption">
            去留言箱处理 →
          </Link>
        </div>
      </div>

      {/* AI 课前 5 分钟班级共性卡点诊断 */}
      <section className="card" style={{ marginBottom: 28, borderLeft: '4px solid var(--primary)' }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <h2 className="title-md">✦ AI 课前 5 分钟共性卡点诊断</h2>
          {overall_insight?.updated_at && (
            <span className="caption">更新于 {formatDate(overall_insight.updated_at)}</span>
          )}
        </div>
        {overall_insight ? (
          <div className="stack" style={{ gap: 10 }}>
            <div className="title-sm" style={{ color: 'var(--text-primary-accent)' }}>
              {overall_insight.headline}
            </div>
            {Array.isArray(overall_insight.teaching_focus) && overall_insight.teaching_focus.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {overall_insight.teaching_focus.map((f, i) => (
                  <li key={i} className="body-sm" style={{ marginBottom: 4 }}>
                    <MathText text={f} />
                  </li>
                ))}
              </ul>
            )}
            {Array.isArray(overall_insight.suggested_actions) && overall_insight.suggested_actions.length > 0 && (
              <div className="row" style={{ gap: 8, marginTop: 4 }}>
                {overall_insight.suggested_actions.map((act, i) => (
                  <span key={i} className="tp-pill">
                    ✅ {act}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="muted body-sm">点击右上角「刷新 AI 讲评诊断」，自动聚类全班学生求助记录并生成课堂讲评建议。</p>
        )}
      </section>

      {/* 题号卡壳热力榜 */}
      <section style={{ marginBottom: 32 }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 className="title-lg">题号查题热力榜（按卡壳人数降序）</h2>
          <div className="tp-legend">
            <span><i className="tp-dot tp-seg-hint" />仅看提示</span>
            <span><i className="tp-dot tp-seg-chat" />AI 追问思路</span>
            <span><i className="tp-dot tp-seg-sol" />查看完整解析</span>
            <span><i className="tp-dot tp-seg-mistake" />收入错题本</span>
          </div>
        </div>

        <div className="stack" style={{ gap: 12 }}>
          {heat_ranking.map((q) => {
            const open = expandedQ === q.id;
            const d = q.depth_counts;
            return (
              <div key={q.id} className="tp-heat-row">
                <div
                  className="row"
                  style={{ justifyContent: 'space-between', cursor: 'pointer' }}
                  onClick={() => setExpandedQ(open ? null : q.id)}
                >
                  <div className="row" style={{ gap: 8 }}>
                    <strong className="title-sm">{q.label}</strong>
                    {q.kp_name && (
                      <span className="tp-tag tp-tag-soft">
                        {q.section_code} {q.section_name} · {q.kp_name}
                      </span>
                    )}
                    {q.class_review_marked && <span className="tp-tag tp-tag-ok">已加入课堂讲评</span>}
                    {q.open_message_count > 0 && (
                      <span className="tp-tag tp-tag-alert">{q.open_message_count} 条未复留言</span>
                    )}
                    {q.auto_match_count > 0 && (
                      <span className="tp-tag tp-tag-accent">含 {q.auto_match_count} 次拍照撞库</span>
                    )}
                  </div>
                  <div className="row" style={{ gap: 12 }}>
                    <span className="body-sm">
                      <strong>{q.helped_students}</strong>/{summary.total_students} 人求助（<strong>{q.help_rate}%</strong>）
                    </span>
                    <span className="caption">平均追问 {q.avg_turns} 轮</span>
                    <span className="caption">{open ? '收起 ▲' : '展开详情 ▼'}</span>
                  </div>
                </div>

                {/* 堆叠柱状条 */}
                <div className="tp-stacked-bar">
                  {d.hint > 0 && <div className="tp-seg-hint" style={{ width: `${(d.hint / totalStu) * 100}%` }} title={`仅看提示 ${d.hint} 人`} />}
                  {d.guided_chat > 0 && <div className="tp-seg-chat" style={{ width: `${(d.guided_chat / totalStu) * 100}%` }} title={`AI 追问 ${d.guided_chat} 人`} />}
                  {d.full_solution > 0 && <div className="tp-seg-sol" style={{ width: `${(d.full_solution / totalStu) * 100}%` }} title={`看完整解析 ${d.full_solution} 人`} />}
                  {d.mistake_saved > 0 && <div className="tp-seg-mistake" style={{ width: `${(d.mistake_saved / totalStu) * 100}%` }} title={`收入错题本 ${d.mistake_saved} 人`} />}
                </div>

                {open && (
                  <div className="stack" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--hairline-soft)' }}>
                    <div className="tp-stem">
                      <MathText text={q.stem} />
                    </div>

                    {/* 单题 AI 共性错因聚类 */}
                    <div className="tp-subbox" style={{ marginTop: 4 }}>
                      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                        <span className="caption">✦ 单题共性错因聚类</span>
                        <button
                          type="button"
                          className="btn btn-text btn-sm"
                          disabled={busyInsight === `q-${q.id}`}
                          onClick={() => void refreshInsight(q.id)}
                        >
                          {busyInsight === `q-${q.id}` ? '聚类分析中…' : '重新聚类本题卡点'}
                        </button>
                      </div>
                      {q.insight ? (
                        <div className="stack" style={{ gap: 6 }}>
                          <strong className="body-sm">{q.insight.headline}</strong>
                          {q.insight.clusters?.map((c, idx) => (
                            <div key={idx} className="body-sm">
                              • <strong>{c.ratio}</strong>（{c.count} 人）：<MathText text={c.pattern} />
                            </div>
                          ))}
                          {q.insight.textbook_tip && (
                            <div className="caption" style={{ color: 'var(--text-teal)' }}>
                              📘 {q.insight.textbook_tip}
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="caption" style={{ margin: 0 }}>
                          点击右上角「重新聚类本题卡点」，AI 会自动总结所有求助学生在这道题上的共性失误。
                        </p>
                      )}
                    </div>

                    {/* 本题求助学生明细 */}
                    {q.student_details.length > 0 && (
                      <div className="stack" style={{ gap: 6 }}>
                        <div className="caption">求助学生卡点摘要：</div>
                        {q.student_details.map((sd) => (
                          <div key={sd.student_id} className="row" style={{ justifyContent: 'space-between', padding: '6px 10px', background: 'var(--surface-soft)', borderRadius: 6 }}>
                            <div className="row" style={{ gap: 8 }}>
                              <strong className="body-sm">{sd.student_name}</strong>
                              <span className={`tp-cell-btn tp-cell-${sd.action_type}`} style={{ minWidth: 0, cursor: 'default' }}>
                                {HELP_ACTION_LABEL[sd.action_type]}
                              </span>
                              {sd.channel === 'auto_match' && <span className="tp-tag tp-tag-accent">拍照自动匹配</span>}
                              <span className="body-sm muted">{sd.summary}</span>
                            </div>
                            <span className="caption">{sd.turn_count} 轮</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 学生 × 题号热力矩阵 */}
      <section>
        <h2 className="title-lg" style={{ marginBottom: 6 }}>学生 × 题号求助热力矩阵</h2>
        <p className="caption" style={{ marginBottom: 12 }}>
          点击任意有色格子可查看该生在这道题的求助详情与和 AI 的完整对话记录。
        </p>

        <div className="tp-matrix-wrap">
          <table className="tp-matrix">
            <thead>
              <tr>
                <th>学生</th>
                {data.questions.map((q) => (
                  <th key={q.id}>{q.label}</th>
                ))}
                <th>求助题数</th>
              </tr>
            </thead>
            <tbody>
              {student_matrix.map((row) => (
                <tr key={row.student_id}>
                  <td>
                    <strong>{row.student_name}</strong>
                    {row.needs_attention && (
                      <span className="tp-tag tp-tag-alert" style={{ marginLeft: 8 }}>重点关注</span>
                    )}
                  </td>
                  {row.cells.map((cell) => (
                    <td key={cell.question_id}>
                      {cell.action_type ? (
                        <button
                          type="button"
                          className={`tp-cell-btn tp-cell-${cell.action_type}`}
                          onClick={() =>
                            setSelectedCell({
                              student_name: row.student_name,
                              label: cell.label,
                              action_type: cell.action_type!,
                              channel: cell.channel,
                              turn_count: cell.turn_count,
                              summary: cell.summary,
                              messages: cell.messages,
                            })
                          }
                        >
                          {HELP_ACTION_LABEL[cell.action_type]}
                          {cell.channel === 'auto_match' ? ' · 拍' : ''}
                        </button>
                      ) : (
                        <span className="tp-cell-btn tp-cell-none">独立完成</span>
                      )}
                    </td>
                  ))}
                  <td><strong>{row.helped_count}</strong> / {data.questions.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {selectedCell && (
          <div className="card" style={{ marginTop: 16 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div className="row">
                <strong className="title-sm">
                  {selectedCell.student_name} · {selectedCell.label} 求助详情
                </strong>
                <span className={`tp-cell-btn tp-cell-${selectedCell.action_type}`} style={{ minWidth: 0 }}>
                  {HELP_ACTION_LABEL[selectedCell.action_type]}
                </span>
                {selectedCell.channel === 'auto_match' && <span className="tp-tag tp-tag-accent">拍照录题自动撞库</span>}
              </div>
              <button type="button" className="btn btn-text btn-sm" onClick={() => setSelectedCell(null)}>
                关闭
              </button>
            </div>
            <p className="body-sm" style={{ margin: '0 0 10px' }}>
              <strong>卡点摘要：</strong>{selectedCell.summary || '暂无摘要'}（共 {selectedCell.turn_count} 轮）
            </p>
            {selectedCell.messages.length > 0 && (
              <div className="tp-chat-list">
                {selectedCell.messages.map((m, i) => (
                  <div key={i} className={`tp-chat-bubble ${m.role}`}>
                    <div className="caption" style={{ marginBottom: 3 }}>
                      {m.role === 'user' ? selectedCell.student_name : 'AI 助教'}
                    </div>
                    <MathText text={m.content} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
