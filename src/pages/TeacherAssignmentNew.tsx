import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  api,
  type AssignmentDraftQuestion,
  type Classroom,
  type Difficulty,
  type KnowledgePoint,
  type PaperDetail,
  type SourceFormat,
} from '../api';
import { MathText } from '../components/MathText';
import { extractAssignmentFile } from '../docImport';

interface BankItem {
  id: number;
  kp_id: number;
  title: string;
  stem: string;
  difficulty: Difficulty;
  solution: string;
  answer: string;
  hint: string;
  chapter: string;
  section_code: string;
  section_name: string;
  kp_name: string;
}

const SAMPLE_PASTE = `高一数学 第2章不等式与集合 随堂作业

1. 解分式不等式 $\\dfrac{x - 5}{x + 3} \\le 0$。
答案：$(-3, 5]$
解析：等价于 $(x-5)(x+3) \\le 0$ 且 $x+3 \\neq 0$，排除分母零点 $x=-3$ 得 $(-3, 5]$。

2. 已知集合 $A = \\{x \\mid a - 2 \\le x \\le 2a + 1\\}$，$B = [-1, 6]$，若 $A \\subseteq B$，求实数 $a$ 的取值范围。
答案：$(-\\infty, -3) \\cup [1, \\frac{5}{2}]$
解析：分 $A = \\varnothing$（$a-2 > 2a+1 \\Rightarrow a < -3$）与 $A \\neq \\varnothing$（$1 \\le a \\le \\frac{5}{2}$）两类取并集。

3. 已知 $x \\ge 5$，求 $f(x) = x + \\dfrac{16}{x}$ 的最小值。
答案：$\\dfrac{41}{5}$
解析：基本不等式取等点 $x = 4 \\notin [5, +\\infty)$，由对勾函数在 $[4, +\\infty)$ 递增得 $f_{\\min} = f(5) = \\dfrac{41}{5}$。`;

export function TeacherAssignmentNewPage() {
  const navigate = useNavigate();
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [kps, setKps] = useState<KnowledgePoint[]>([]);
  const [bank, setBank] = useState<BankItem[]>([]);

  const [importTab, setImportTab] = useState<'file' | 'paste' | 'bank'>('file');
  const [forcePdfImage, setForcePdfImage] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseNote, setParseNote] = useState('');
  const [err, setErr] = useState('');

  // 发布配置
  const [classId, setClassId] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState(
    '遇到卡壳请点题旁「问 AI 思路」获取苏格拉底引导；若 AI 仍未讲明白，可直接留言给老师。',
  );
  const [aiMode, setAiMode] = useState<'guided' | 'open'>('guided');
  const [allowFull, setAllowFull] = useState(true);
  const [sourceFormat, setSourceFormat] = useState<SourceFormat>('manual');
  const [sourceFilename, setSourceFilename] = useState('');
  const [sourcePaperId, setSourcePaperId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<AssignmentDraftQuestion[]>([]);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    Promise.all([
      api<{ items: Classroom[] }>('/classes'),
      api<{ items: KnowledgePoint[] }>('/knowledge-points'),
      api<{ items: BankItem[] }>('/teacher/question-bank'),
    ])
      .then(([clsRes, kpRes, bankRes]) => {
        setClasses(clsRes.items);
        if (clsRes.items[0]) setClassId(clsRes.items[0].id);
        setKps(kpRes.items);
        setBank(bankRes.items);
      })
      .catch((e) => setErr((e as Error).message));
  }, []);

  const parseTextAndLoad = async (text: string, filename: string, fmt: SourceFormat) => {
    setParsing(true);
    setErr('');
    try {
      const res = await api<{
        title_suggestion: string;
        questions: AssignmentDraftQuestion[];
        used_ai: boolean;
      }>('/teacher/assignments/parse', {
        method: 'POST',
        json: { text, filename, source_format: fmt },
      });
      if (!title.trim()) setTitle(res.title_suggestion);
      setSourcePaperId(null);
      setSourceFormat(fmt);
      setSourceFilename(filename);
      setQuestions(res.questions);
      setParseNote(
        `成功拆出 ${res.questions.length} 道题（${res.used_ai ? 'DeepSeek 智能拆题 + 自动分离答案' : '本地规则拆题 + 自动分离答案'}），请在下方核对后一键发布。`,
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setParsing(false);
    }
  };

  const runImagePaperImport = async (images: File[], filename: string, fmt: SourceFormat) => {
    setParsing(true);
    setErr('');
    setParseNote('正在上传试卷图片并调用视觉切题管线，请稍候…');
    try {
      const fd = new FormData();
      fd.append('title', filename.replace(/\.[^.]+$/, ''));
      fd.append('split_subquestions', '1');
      for (const img of images) fd.append('files', img);

      const created = await api<{ paper: { id: number }; job: { id: number } }>('/papers', {
        method: 'POST',
        body: fd,
      });
      const paperId = created.paper.id;


      // 最多轮询 12 秒等待本地 Worker 切题；若未启动 Worker 则给出清晰提示
      let detail: PaperDetail | null = null;
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        detail = await api<PaperDetail>(`/papers/${paperId}`);
        if (detail.paper.status === 'awaiting_selection' || detail.paper.status === 'done') break;
        if (detail.paper.status === 'failed') {
          throw new Error(detail.job?.error || '视觉切题失败');
        }
      }

      if (detail && detail.candidates.length > 0) {
        const res = await api<{ title_suggestion: string; questions: AssignmentDraftQuestion[] }>(
          '/teacher/assignments/from-paper',
          { method: 'POST', json: { paper_id: paperId } },
        );
        if (!title.trim()) setTitle(res.title_suggestion);
        setSourcePaperId(paperId);
        setSourceFormat(fmt);
        setSourceFilename(filename);
        setQuestions(res.questions);
        setParseNote(`已通过视觉切题拆出 ${res.questions.length} 道题，请核对题干与知识点后发布。`);
      } else {
        setParseNote(
          `图片已上传至切题队列（批次 #${paperId}）。如当前未启动本地 AI Worker（npm run ai:worker），可稍后刷新或直接使用 Word / 文字版 PDF / 文本导入立即拆题。`,
        );
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErr('');
    setParseNote('');
    setParsing(true);
    try {
      const files = Array.from(fileList);
      if (files.length > 1 && files.every((f) => f.type.startsWith('image/'))) {
        await runImagePaperImport(files, files[0].name, 'image');
        return;
      }
      if (files.length > 1) throw new Error('请一次导入一份文档，或选择多张照片');
      const doc = await extractAssignmentFile(files[0], { forcePdfImage });
      setParseNote(doc.note || '');
      if (doc.kind === 'text' && doc.text) {
        await parseTextAndLoad(doc.text, doc.filename, doc.source_format);
      } else if (doc.kind === 'images' && doc.images && doc.images.length > 0) {
        await runImagePaperImport(doc.images, doc.filename, doc.source_format);
      } else {
        throw new Error('未能提取题目，请检查文件内容或改用图片导入');
      }
    } catch (e) {
      setErr((e as Error).message);
      setParsing(false);
    }
  };

  const addFromBank = (item: BankItem) => {
    setQuestions((prev) => {
      if (prev.some((q) => q.source_variant_id === item.id)) return prev;
      const seq = prev.length + 1;
      return [
        ...prev,
        {
          seq_no: seq,
          label: `第${seq}题`,
          stem: item.stem,
          answer: item.answer,
          solution: item.solution,
          hint: item.hint,
          kp_id: item.kp_id,
          difficulty: item.difficulty,
          intent_note: `沪教版 ${item.section_code} ${item.section_name}`,
          source_variant_id: item.id,
        },
      ];
    });
    if (!title.trim()) setTitle(`沪教版《必修第一册》精选巩固作业`);
  };

  const addBlankQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        seq_no: prev.length + 1,
        label: `第${prev.length + 1}题`,
        stem: '',
        answer: '',
        solution: '',
        hint: '',
        kp_id: null,
        difficulty: 'medium',
        intent_note: '',
      },
    ]);
  };

  const updateQuestion = (idx: number, patch: Partial<AssignmentDraftQuestion>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const removeQuestion = (idx: number) => {
    setQuestions((prev) =>
      prev.filter((_, i) => i !== idx).map((q, i) => ({ ...q, seq_no: i + 1, label: `第${i + 1}题` })),
    );
  };

  const publish = async () => {
    if (!classId) return setErr('请先选择一个发布班级');
    if (!title.trim()) return setErr('请填写作业标题');
    const valid = questions.filter((q) => q.stem.trim().length > 0);
    if (valid.length === 0) return setErr('请至少导入或添加 1 道有效题目');

    setPublishing(true);
    setErr('');
    try {
      const res = await api<{ item: { id: number } }>('/teacher/assignments', {
        method: 'POST',
        json: {
          class_id: classId,
          title: title.trim(),
          description: description.trim(),
          ai_mode: aiMode,
          allow_full_solution: aiMode === 'open' || allowFull,
          source_format: sourceFormat,
          source_filename: sourceFilename,
          source_paper_id: sourcePaperId,
          questions: valid,
        },
      });
      navigate(`/teacher/assignments/${res.item.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">多格式电子卷智能导入 · 统一审核发布台</p>
          <h1 className="display-md">导入并发布班级作业</h1>
          <p className="muted">
            直接拖入老师电脑里的 Word (.docx)、PDF (.pdf)、Markdown/文本 (.md/.txt) 或作业照片，自动拆题、剥离答案并匹配沪教版 30 知识点。
          </p>
        </div>
      </div>

      {err && <div className="form-error" style={{ marginBottom: 16 }}>{err}</div>}
      {parseNote && <div className="tp-banner-ok" style={{ marginBottom: 16 }}>{parseNote}</div>}

      {/* 第一步：导入来源选择 */}
      <section className="card" style={{ marginBottom: 24 }}>
        <div className="tabs" style={{ marginBottom: 18 }}>
          <button className={`tab${importTab === 'file' ? ' active' : ''}`} onClick={() => setImportTab('file')}>
            📄 上传电子版 / 照片（.docx / .pdf / .md / 图片）
          </button>
          <button className={`tab${importTab === 'paste' ? ' active' : ''}`} onClick={() => setImportTab('paste')}>
            📋 直接粘贴题目文本
          </button>
          <button className={`tab${importTab === 'bank' ? ' active' : ''}`} onClick={() => setImportTab('bank')}>
            📚 从沪教版预置题库选题
          </button>
        </div>

        {importTab === 'file' && (
          <div className="stack">
            <label className="tp-dropzone" style={{ cursor: 'pointer' }}>
              <input
                type="file"
                multiple
                accept=".docx,.pdf,.md,.txt,.tex,image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
                disabled={parsing}
                onChange={(e) => {
                  void handleFileChange(e.target.files);
                  e.target.value = '';
                }}
              />
              <div className="title-md" style={{ marginBottom: 6 }}>
                {parsing ? '正在解析电子作业并智能拆题…' : '点击选择电子版作业或试卷照片'}
              </div>
              <p className="body-sm muted" style={{ margin: 0 }}>
                支持 <strong>Word (.docx 含原生公式)</strong>、<strong>PDF (文字版自动拆题 / 扫描版自动转图切题)</strong>、
                <strong>Markdown / TXT / LaTeX</strong>、<strong>JPG / PNG 照片</strong>
              </p>
            </label>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <label className="row body-sm" style={{ cursor: 'pointer', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={forcePdfImage}
                  onChange={(e) => setForcePdfImage(e.target.checked)}
                />
                <span>PDF 强制按图片切题（适用于复杂公式/扫描件 PDF）</span>
              </label>
              <button
                type="button"
                className="btn btn-text btn-sm"
                onClick={() => {
                  setImportTab('paste');
                  setPasteText(SAMPLE_PASTE);
                }}
              >
                填入一份沪教版示例电子卷快速体验 →
              </button>
            </div>
          </div>
        )}

        {importTab === 'paste' && (
          <div className="stack">
            <textarea
              className="textarea"
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="直接从 Word / 网页 / 题库复制整份作业粘贴到这里（带参考答案也没关系，系统会自动将答案与题干分离，防止泄露给学生）"
            />
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPasteText(SAMPLE_PASTE)}>
                填入示例作业文本
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={parsing || !pasteText.trim()}
                onClick={() => void parseTextAndLoad(pasteText, '粘贴导入作业', 'text')}
              >
                {parsing ? '正在智能拆题…' : '✦ 智能拆题并分离答案'}
              </button>
            </div>
          </div>
        )}

        {importTab === 'bank' && (
          <div className="stack" style={{ maxHeight: 360, overflowY: 'auto' }}>
            {bank.map((b) => {
              const added = questions.some((q) => q.source_variant_id === b.id);
              return (
                <div key={b.id} className="tp-subbox" style={{ marginTop: 0 }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <span className="tp-tag tp-tag-soft">
                      {b.section_code} {b.section_name} · {b.title}
                    </span>
                    <button
                      type="button"
                      className={`btn btn-sm ${added ? 'btn-secondary' : 'btn-primary'}`}
                      onClick={() => addFromBank(b)}
                    >
                      {added ? '已加入 ✓' : '+ 加入作业'}
                    </button>
                  </div>
                  <div className="body-sm">
                    <MathText text={b.stem} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 第二步：作业配置 + 统一核对发布台 */}
      <section className="card" style={{ marginBottom: 24 }}>
        <h2 className="title-md" style={{ marginBottom: 16 }}>作业配置与 AI 辅导护栏</h2>
        <div className="tp-card-grid">
          <div className="field">
            <label>发布班级</label>
            <select className="input" value={classId} onChange={(e) => setClassId(Number(e.target.value))}>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}（{c.student_count ?? 0} 人 · 邀请码 {c.invite_code}）
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>作业标题</label>
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：第2章《不等式》周三晚间巩固作业"
            />
          </div>
          <div className="field">
            <label>AI 辅导策略</label>
            <select className="input" value={aiMode} onChange={(e) => setAiMode(e.target.value as 'guided' | 'open')}>
              <option value="guided">苏格拉底引导模式（推荐：启发思路、不直接喂答案）</option>
              <option value="open">开放解析模式（允许直接查看思路与解析）</option>
            </select>
          </div>
          <div className="field" style={{ justifyContent: 'center' }}>
            <label>解析权限</label>
            <label className="row body-sm" style={{ cursor: 'pointer', marginTop: 6 }}>
              <input type="checkbox" disabled={aiMode === 'open'} checked={aiMode === 'open' || allowFull} onChange={(e) => setAllowFull(e.target.checked)} />
              <span>允许学生卡壳时主动点击「查看完整解析」（后台会记录求助深度）</span>
            </label>
          </div>
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label>作业说明（选填）</label>
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
      </section>

      {/* 题目审核列表 */}
      <section className="stack" style={{ gap: 16 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="title-lg">题目核对台（共 {questions.length} 题 · 答案已自动隔离，不会直接显示给学生）</h2>
          <div className="row">
            <button type="button" className="btn btn-secondary btn-sm" onClick={addBlankQuestion}>
              + 手动加一题
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={publishing || questions.length === 0}
              onClick={() => void publish()}
            >
              {publishing ? '正在发布…' : `🚀 一键发布到班级（${questions.length} 题）`}
            </button>
          </div>
        </div>

        {questions.length === 0 ? (
          <div className="card tp-empty">
            <p className="muted">还没有题目。在上方上传电子文档、粘贴文本或从题库勾选即可自动生成题目核对列表。</p>
          </div>
        ) : (
          questions.map((q, idx) => (
            <div key={idx} className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                <div className="row">
                  <input
                    className="input"
                    style={{ width: 96 }}
                    value={q.label}
                    onChange={(e) => updateQuestion(idx, { label: e.target.value })}
                  />
                  <select
                    className="input"
                    style={{ maxWidth: 320 }}
                    value={q.kp_id ?? ''}
                    onChange={(e) => updateQuestion(idx, { kp_id: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">自动/选择沪教版知识点…</option>
                    {kps.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.section_code} {k.section_name} · {k.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="input"
                    style={{ width: 100 }}
                    value={q.difficulty}
                    onChange={(e) => updateQuestion(idx, { difficulty: e.target.value as Difficulty })}
                  >
                    <option value="basic">基础</option>
                    <option value="medium">中等</option>
                    <option value="hard">进阶</option>
                  </select>
                </div>
                <button type="button" className="btn btn-text btn-sm" onClick={() => removeQuestion(idx)}>
                  删除
                </button>
              </div>

              <div className="tp-card-grid">
                <div className="field">
                  <label>题干（支持 LaTeX：$...$）</label>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={q.stem}
                    onChange={(e) => updateQuestion(idx, { stem: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>公式渲染预览（学生端所见）</label>
                  <div className="tp-subbox" style={{ marginTop: 0, minHeight: 84 }}>
                    <MathText text={q.stem || '（待填写题干）'} />
                  </div>
                </div>
              </div>

              <div className="tp-card-grid" style={{ marginTop: 10 }}>
                <div className="field">
                  <label>隔离后的参考答案（仅教师及解锁后可见）</label>
                  <input
                    className="input"
                    value={q.answer}
                    onChange={(e) => updateQuestion(idx, { answer: e.target.value })}
                    placeholder="选填"
                  />
                </div>
                <div className="field">
                  <label>启发提示（学生点「看提示」时展示）</label>
                  <input
                    className="input"
                    value={q.hint}
                    onChange={(e) => updateQuestion(idx, { hint: e.target.value })}
                    placeholder="选填"
                  />
                </div>
              </div>
              <div className="field" style={{ marginTop: 10 }}>
                <label>详细解析（供 AI 校验思路与学生解锁解析）</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={q.solution}
                  onChange={(e) => updateQuestion(idx, { solution: e.target.value })}
                  placeholder="选填"
                />
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
