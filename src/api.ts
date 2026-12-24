export type Status = 'todo' | 'corrected' | 'review';

export const STATUS_LABEL: Record<Status, string> = {
  todo: '待订正',
  corrected: '已订正',
  review: '待复习',
};

export type PipelineState = 'manual' | 'transcribing' | 'needs_review' | 'solving' | 'ready' | 'failed';

export const PIPELINE_STATE_LABEL: Record<PipelineState, string> = {
  manual: '手动录入',
  transcribing: '识别中',
  needs_review: '待核对',
  solving: '解题中',
  ready: '已完成',
  failed: '处理失败',
};

export const ERROR_CAUSES = ['概念不清', '审题错误', '方法不会', '计算错误', '粗心'] as const;

export type UserRole = 'student' | 'teacher';

export interface User {
  id: number;
  username: string;
  nickname: string;
  role: UserRole;
  unread_messages?: number;
}

export type HelpActionType = 'hint' | 'guided_chat' | 'full_solution' | 'mistake_saved';
export type HelpChannel = 'direct' | 'auto_match';
export type SourceFormat = 'manual' | 'image' | 'docx' | 'pdf' | 'text' | 'exam';
export type Difficulty = 'basic' | 'medium' | 'hard';

export const HELP_ACTION_LABEL: Record<HelpActionType, string> = {
  hint: '看提示',
  guided_chat: 'AI 追问思路',
  full_solution: '看完整解析',
  mistake_saved: '收入错题本',
};

export const SOURCE_FORMAT_LABEL: Record<SourceFormat, string> = {
  manual: '手动/题库',
  image: '拍照切题',
  docx: 'Word 导入',
  pdf: 'PDF 导入',
  text: '文本/MD 导入',
  exam: '补漏卷发布',
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  basic: '基础',
  medium: '中等',
  hard: '进阶',
};

export interface Classroom {
  id: number;
  teacher_id?: number;
  teacher_name?: string;
  name: string;
  grade: string;
  subject: string;
  invite_code: string;
  student_count?: number;
  assignment_count?: number;
  open_messages?: number;
  joined_at?: string;
  created_at?: string;
}

export interface AssignmentSummary {
  id: number;
  class_id: number;
  class_name: string;
  teacher_name?: string;
  title: string;
  description: string;
  ai_mode: 'guided' | 'open';
  allow_full_solution: number;
  source_format: SourceFormat;
  source_filename: string;
  status: 'draft' | 'published' | 'closed';
  due_at: string | null;
  created_at: string;
  question_count: number;
  class_student_count?: number;
  helped_students?: number;
  help_events?: number;
  open_messages?: number;
  my_helped_questions?: number;
  unread_replies?: number;
}

export interface AssignmentDraftQuestion {
  seq_no: number;
  label: string;
  stem: string;
  answer: string;
  solution: string;
  hint: string;
  kp_id: number | null;
  difficulty: Difficulty;
  intent_note: string;
  crop_r2_key?: string | null;
  source_variant_id?: number | null;
}

export interface TeacherMessageItem {
  id: number;
  assignment_id: number;
  assignment_title?: string;
  class_name?: string;
  question_id: number;
  question_label?: string;
  question_stem?: string;
  question_answer?: string;
  question_solution?: string;
  section_code?: string | null;
  section_name?: string | null;
  kp_name?: string | null;
  student_id: number;
  student_name?: string;
  display_student?: string;
  help_log_id: number | null;
  student_note: string;
  is_anonymous: number;
  status: 'open' | 'replied' | 'class_review';
  teacher_reply: string;
  replied_at: string | null;
  student_read_at: string | null;
  created_at: string;
  ai_chat_history?: { role: string; content: string; created_at: string }[];
}

export interface GeneratedExamQuestion {
  seq_no: number;
  kp_id: number | null;
  kp_label: string;
  difficulty: Difficulty;
  intent_note: string;
  stem: string;
  answer: string;
  solution: string;
}

export interface GeneratedExam {
  id: number;
  teacher_id: number;
  class_id: number | null;
  class_name?: string | null;
  source_assignment_id: number | null;
  source_assignment_title?: string | null;
  title: string;
  subtitle: string;
  question_count?: number;
  config?: {
    question_count?: number;
    difficulty?: string;
    include_original?: boolean;
    focus_kp_ids?: number[];
  };
  questions?: GeneratedExamQuestion[];
  published_assignment_id?: number | null;
  created_at: string;
  updated_at: string;
}

export interface KnowledgePoint {
  id: number;
  book?: string;
  chapter: string;
  chapter_code?: string;
  section_code?: string;
  section_name?: string;
  name: string;
}

export interface AiCheck {
  claim: string;
  result: string;
  ok: boolean;
  source?: 'tool' | 'model';
  verified?: boolean;
}

export interface AnswerConflict {
  printed: string;
  agent: string;
  note: string;
}

export interface AiMeta {
  transcribe?: {
    printed_answer?: string;
    uncertain?: string[];
    is_multi_question?: boolean;
  };
  solve?: {
    checks?: AiCheck[];
    confidence?: 'high' | 'medium' | 'low';
    answer_conflict?: AnswerConflict;
    warnings?: string[];
    verified_by_tools?: boolean;
    verification_status?: 'verified' | 'unverified' | 'needs_review';
  };
  stale?: {
    reason?: string;
    previous_stem_version?: number;
    invalidated_at?: string;
  };
  last_failed_kind?: 'transcribe' | 'solve' | null;
}

export interface Mistake {
  id: number;
  source: string;
  stem: string;
  stem_version?: number;
  my_answer: string;
  correct_answer: string;
  error_causes: string[];
  error_note: string;
  correction: string;
  status: Status;
  pipeline_state: PipelineState;
  ai_meta: AiMeta;
  created_at: string;
  updated_at: string;
  knowledge_points: KnowledgePoint[];
  image_ids: number[];
}

export interface Profile {
  username: string;
  nickname: string;
  school: string;
  grade: string;
  class_name: string;
}

export interface Stats {
  total: number;
  counts: Record<Status, number>;
  topKnowledgePoints: (KnowledgePoint & { n: number })[];
}

export type AiJobStatus = 'pending' | 'processing' | 'done' | 'failed';
export type AiJobKind =
  | 'transcribe'
  | 'solve'
  | 'segment'
  | 'ocr'
  | 'explain'
  | 'generate_variant'
  | 'explain_variant'
  | 'consolidate_memory';

export type MasteryState = 'unlearned' | 'learning' | 'consolidating' | 'mastered';

export const MASTERY_LABEL: Record<MasteryState, string> = {
  unlearned: '尚未学习',
  learning: '学习中',
  consolidating: '待巩固',
  mastered: '已掌握',
};

export type ExplainStyle = 'foundation' | 'guided' | 'concise';

export const EXPLAIN_STYLE_LABEL: Record<ExplainStyle, string> = {
  foundation: '基础慢讲',
  guided: '引导启发',
  concise: '精炼提速',
};

export const EXPLAIN_STYLE_DESC: Record<ExplainStyle, string> = {
  foundation: '多铺垫概念定义与前置公式，步幅更细，每步讲透原理',
  guided: '先点破解题切入点与常见卡点，再展开关键推导',
  concise: '直击核心转化与易错边界，表达紧凑适合提速复盘',
};

export interface LearningPreferences {
  explain_style: ExplainStyle;
  daily_goal: number;
}

export interface TextbookEntry {
  id: number;
  book: string;
  chapter_code: string;
  chapter_name: string;
  section_code: string;
  section_name: string;
  kp_id: number | null;
  entry_type: 'definition' | 'theorem' | 'example' | 'caution' | 'summary';
  title: string;
  content: string;
  page_ref: string;
  scope_guard: string;
}

export const TEXTBOOK_TYPE_LABEL: Record<TextbookEntry['entry_type'], string> = {
  definition: '定义',
  theorem: '定理/公式',
  example: '经典例题',
  caution: '范围与易错',
  summary: '内容提要',
};

export interface MemoryEvidence {
  type: 'mistake' | 'attempt' | 'manual';
  id?: number;
  label: string;
}

export interface MemoryFact {
  id: number;
  kp_id: number | null;
  chapter: string | null;
  section_code: string | null;
  kp_name: string | null;
  category: 'misconception' | 'habit' | 'strength';
  statement: string;
  evidence: MemoryEvidence[];
  seen_count: number;
  confidence: 'observing' | 'recurring' | 'pinned';
  status: 'active' | 'resolved' | 'dismissed';
  origin: 'ai' | 'manual';
  created_at: string;
  updated_at: string;
}

export interface ProfileSynthesis {
  summary_text: string;
  focus_points: string[];
  recent_wins: string[];
  last_consolidated_at: string | null;
  pending_l1_count: number;
}

export interface ArchiveRecommendation {
  kp_id: number;
  chapter: string;
  section_code?: string;
  section_name?: string;
  name: string;
  state: MasteryState;
  priority_rank: number;
  priority_kind: 'due_retest' | 'weak_learning' | 'consolidating_next';
  badge: string;
  reason: string;
  mistake_count: number;
  top_cause: string | null;
  recommended_variant_id: number | null;
  recommended_variant_title: string | null;
  recommended_variant_tier: 'basic' | 'deep' | null;
  has_video: boolean;
  prereq_tip?: { kp_id: number; section_code: string; name: string; note: string } | null;
}

export interface ArchiveChapterItem {
  id: number;
  book?: string;
  chapter: string;
  section_code?: string;
  section_name?: string;
  name: string;
  state: MasteryState;
  mistake_count: number;
  attempt_count: number;
  next_review_at: string | null;
  due_retest: boolean;
  variant_count: number;
  deep_variant_count: number;
}

export interface ArchiveEvent {
  id: number;
  kp_id?: number;
  chapter?: string;
  kp_name?: string;
  from_state: MasteryState;
  to_state: MasteryState;
  reason: string;
  evidence_type: string;
  mistake_id: number | null;
  variant_id: number | null;
  attempt_id: number | null;
  created_at: string;
  mistake_source: string | null;
  variant_title: string | null;
}

export interface ArchiveSummary {
  preferences: LearningPreferences;
  overview: {
    total_kps: number;
    counts: Record<MasteryState, number>;
    today_attempts: number;
    daily_goal: number;
    total_attempts: number;
    independent_rate: number | null;
    total_mistakes: number;
  };
  recommendations: ArchiveRecommendation[];
  chapters: { chapter: string; book?: string; items: ArchiveChapterItem[] }[];
  error_causes: { cause: string; count: number }[];
  recent_events: ArchiveEvent[];
  memory_facts?: MemoryFact[];
  memory_synthesis?: ProfileSynthesis;
}

export interface PracticeVariantSummary {
  id: number;
  kp_id: number;
  chapter?: string;
  kp_name?: string;
  source_mistake_id: number | null;
  variant_kind: 'immediate' | 'followup';
  tier: 'basic' | 'deep';
  title: string;
  stem: string;
  origin: 'preset' | 'ai';
  has_video: boolean;
  created_at: string;
  last_attempt?: {
    is_independent_success: number;
    key_steps_correct: number;
    final_correct: number;
    used_hints: number;
    created_at: string;
  } | null;
}

export interface ArchiveKpDetail {
  knowledge_point: KnowledgePoint;
  mastery: {
    state: MasteryState;
    consecutive_independent: number;
    first_independent_variant_id: number | null;
    first_independent_at: string | null;
    last_attempt_at: string | null;
    next_review_at: string | null;
    due_retest: boolean;
    hours_since_first: number | null;
  };
  events: ArchiveEvent[];
  mistakes: {
    id: number;
    source: string;
    stem: string;
    status: Status;
    error_causes: string[];
    error_note: string;
    created_at: string;
  }[];
  variants: PracticeVariantSummary[];
  textbook_entries?: TextbookEntry[];
  prerequisites?: { id: number; section_code: string; name: string; note: string; state: MasteryState }[];
  memory_facts?: MemoryFact[];
}

export interface VariantStepPublic {
  role: 'strategy' | 'key_step' | 'final_answer';
  label: string;
  prompt: string;
  options: string[];
}

export interface VariantHint {
  level: number;
  title: string;
  content: string;
}

export interface PracticeDialogTurn {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  verdict: '' | 'pass' | 'partial' | 'stuck' | 'gave_up';
  created_at: string;
}

export interface PracticeChatResponse {
  verdict: 'pass' | 'partial' | 'stuck' | 'gave_up';
  reply: string;
  covered_points: string[];
  missing_points: string[];
  finished: boolean;
  is_mock?: boolean;
  reference_solution?: string;
  mastery?: {
    from_state: MasteryState;
    to_state: MasteryState;
    changed: boolean;
    reason: string;
    next_review_at: string | null;
  } | null;
  explain_page?: ExplainPageData | null;
}

export interface PracticeVariantDetail {
  variant: {
    id: number;
    kp_id: number;
    source_mistake_id: number | null;
    variant_kind: 'immediate' | 'followup';
    tier: 'basic' | 'deep';
    title: string;
    stem: string;
    origin: 'preset' | 'ai';
    has_video: boolean;
    created_at: string;
    steps: VariantStepPublic[];
    hints: VariantHint[];
    quick_chips?: string[];
  };
  knowledge_point: KnowledgePoint | null;
  mastery_state: MasteryState;
  session_status?: 'active' | 'passed' | 'gave_up';
  finished?: boolean;
  has_more_turns?: boolean;
  last_outcome?: PracticeChatResponse | null;
  last_attempt: {
    id: number;
    key_steps_correct: boolean;
    final_correct: boolean;
    used_hints: number;
    is_independent_success: boolean;
    created_at: string;
  } | null;
  dialog_turns?: PracticeDialogTurn[];
  explain_page?: ExplainPageData | null;
  textbook_entries?: TextbookEntry[];
}

export interface PracticeAttemptResult {
  attempt_id: number;
  step_results: boolean[];
  key_steps_correct: boolean;
  final_correct: boolean;
  used_hints: number;
  is_independent_success: boolean;
  mastery: {
    from_state: MasteryState;
    to_state: MasteryState;
    changed: boolean;
    reason: string;
    next_review_at: string | null;
  };
  steps_review: {
    role: 'strategy' | 'key_step' | 'final_answer';
    label: string;
    correct_index: number;
    selected_index: number;
    correct: boolean;
    explanation: string;
  }[];
  explain_page: ExplainPageData | null;
}

export type PaperStatus = 'uploaded' | 'segmenting' | 'awaiting_selection' | 'done' | 'failed';

export const PAPER_STATUS_LABEL: Record<PaperStatus, string> = {
  uploaded: '等待切题',
  segmenting: '正在切题',
  awaiting_selection: '待勾选错题',
  done: '已导入',
  failed: '切题失败',
};

export interface PaperImport {
  id: number;
  title: string;
  status: PaperStatus;
  page_count: number;
  split_subquestions?: boolean;
  default_error_causes?: string[];
  default_error_note?: string;
  created_at: string;
  updated_at: string;
}

export interface PaperPage {
  id: number;
  page_no: number;
  rotation: number;
  width: number | null;
  height: number | null;
}

export interface PaperCandidate {
  id: number;
  page_id: number;
  label: string;
  parent_label: string;
  sub_label: string;
  preview_stem: string;
  has_parent_image: boolean;
  bbox: number[];
  suspected_wrong: boolean;
  wrong_evidence: string;
  continues_next: boolean;
  mistake_id: number | null;
}

export interface PaperDetail {
  paper: PaperImport;
  pages: PaperPage[];
  candidates: PaperCandidate[];
  job: AiJob | null;
}

export interface AiJob {
  id: number;
  mistake_id: number | null;
  paper_id?: number | null;
  kp_id?: number | null;
  variant_id?: number | null;
  kind: AiJobKind;
  status: AiJobStatus;
  stage: string;
  progress: number;
  stem_version?: number | null;
  is_stale?: boolean;
  result: string;
  error: string;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExplainStep {
  t: string;
  d: string;
  cap?: string;
  dur?: number;
}

export interface NumberLineInterval {
  from: number | null;
  to: number | null;
  left: 'open' | 'closed' | 'inf';
  right: 'open' | 'closed' | 'inf';
  row: number;
  label: string;
  accent?: boolean;
  seg: number;
}

export type ExplainVisual =
  | {
      kind: 'numberline';
      range: [number, number];
      ticks?: number[];
      intervals: NumberLineInterval[];
      note?: { text: string; seg: number };
    }
  | {
      kind: 'function';
      xr: [number, number];
      yr: [number, number];
      xl?: string;
      yl?: string;
      curves: { expr: string; label?: string; accent?: boolean; seg: number }[];
      points?: { x: number; y: number; label?: string; open?: boolean; accent?: boolean; seg: number }[];
      vlines?: { x: number; label?: string; seg: number }[];
      hlines?: { y: number; label?: string; seg: number }[];
      note?: { text: string; seg: number };
    };

export interface ExplainPageData {
  version: 1;
  title: string;
  type: 'choice' | 'fill' | 'solve';
  topic: string;
  summary: string;
  diagnosis?: string;
  textbook_ref?: string;
  stem: string;
  ans: string;
  steps: ExplainStep[];
  visual?: ExplainVisual | null;
  isMock?: boolean;
}

function isFiniteRangeTuple(v: unknown): v is [number, number] {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    v[0] < v[1]
  );
}

/** 防御性校验并清洗可视化配置；缺少必需字段（curves / intervals / 合法范围）时降级为 null（纯文字）。 */
export function sanitizeExplainVisual(rawVisual: unknown): ExplainVisual | null {
  if (!rawVisual || typeof rawVisual !== 'object' || Array.isArray(rawVisual)) return null;
  const v = rawVisual as Record<string, unknown>;

  const noteRaw = v.note;
  const note =
    noteRaw && typeof noteRaw === 'object' && !Array.isArray(noteRaw) && typeof (noteRaw as { text?: unknown }).text === 'string'
      ? {
          text: String((noteRaw as { text: string }).text),
          seg: Number.isInteger((noteRaw as { seg?: unknown }).seg) ? Number((noteRaw as { seg: number }).seg) : 0,
        }
      : undefined;

  if (v.kind === 'function') {
    if (!isFiniteRangeTuple(v.xr) || !isFiniteRangeTuple(v.yr)) return null;
    if (!Array.isArray(v.curves)) return null;
    const curves = v.curves
      .filter(
        (c): c is { expr: string; label?: string; accent?: boolean; seg: number } =>
          Boolean(c && typeof c === 'object' && typeof (c as { expr?: unknown }).expr === 'string' && String((c as { expr: string }).expr).trim()),
      )
      .map((c) => ({
        expr: c.expr.trim(),
        label: typeof c.label === 'string' ? c.label : undefined,
        accent: Boolean(c.accent),
        seg: Number.isInteger(c.seg) ? c.seg : 0,
      }));
    if (curves.length === 0) return null;

    const points = Array.isArray(v.points)
      ? v.points
          .filter(
            (p): p is { x: number; y: number; label?: string; open?: boolean; accent?: boolean; seg: number } =>
              Boolean(
                p &&
                  typeof p === 'object' &&
                  typeof (p as { x?: unknown }).x === 'number' &&
                  Number.isFinite((p as { x: number }).x) &&
                  typeof (p as { y?: unknown }).y === 'number' &&
                  Number.isFinite((p as { y: number }).y),
              ),
          )
          .map((p) => ({
            x: p.x,
            y: p.y,
            label: typeof p.label === 'string' ? p.label : undefined,
            open: Boolean(p.open),
            accent: Boolean(p.accent),
            seg: Number.isInteger(p.seg) ? p.seg : 0,
          }))
      : [];

    const vlines = Array.isArray(v.vlines)
      ? v.vlines
          .filter(
            (l): l is { x: number; label?: string; seg: number } =>
              Boolean(l && typeof l === 'object' && typeof (l as { x?: unknown }).x === 'number' && Number.isFinite((l as { x: number }).x)),
          )
          .map((l) => ({
            x: l.x,
            label: typeof l.label === 'string' ? l.label : undefined,
            seg: Number.isInteger(l.seg) ? l.seg : 0,
          }))
      : [];

    const hlines = Array.isArray(v.hlines)
      ? v.hlines
          .filter(
            (l): l is { y: number; label?: string; seg: number } =>
              Boolean(l && typeof l === 'object' && typeof (l as { y?: unknown }).y === 'number' && Number.isFinite((l as { y: number }).y)),
          )
          .map((l) => ({
            y: l.y,
            label: typeof l.label === 'string' ? l.label : undefined,
            seg: Number.isInteger(l.seg) ? l.seg : 0,
          }))
      : [];

    return {
      kind: 'function',
      xr: v.xr,
      yr: v.yr,
      xl: typeof v.xl === 'string' ? v.xl : undefined,
      yl: typeof v.yl === 'string' ? v.yl : undefined,
      curves,
      points,
      vlines,
      hlines,
      note,
    };
  }

  if (v.kind === 'numberline') {
    if (!isFiniteRangeTuple(v.range)) return null;
    if (!Array.isArray(v.intervals)) return null;
    const intervals = v.intervals
      .filter((iv): iv is NumberLineInterval => Boolean(iv && typeof iv === 'object'))
      .map((iv) => ({
        from: typeof iv.from === 'number' && Number.isFinite(iv.from) ? iv.from : null,
        to: typeof iv.to === 'number' && Number.isFinite(iv.to) ? iv.to : null,
        left: (iv.left === 'open' || iv.left === 'closed' || iv.left === 'inf' ? iv.left : 'open') as 'open' | 'closed' | 'inf',
        right: (iv.right === 'open' || iv.right === 'closed' || iv.right === 'inf' ? iv.right : 'open') as 'open' | 'closed' | 'inf',
        row: typeof iv.row === 'number' && Number.isFinite(iv.row) ? iv.row : -48,
        label: typeof iv.label === 'string' ? iv.label : '',
        accent: Boolean(iv.accent),
        seg: Number.isInteger(iv.seg) ? iv.seg : 0,
      }));
    if (intervals.length === 0) return null;

    const ticks = Array.isArray(v.ticks)
      ? v.ticks.filter((t): t is number => typeof t === 'number' && Number.isFinite(t))
      : undefined;

    return {
      kind: 'numberline',
      range: v.range,
      ticks,
      intervals,
      note,
    };
  }

  return null;
}

export function sanitizeExplainPage(raw: unknown): ExplainPageData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<ExplainPageData>;
  if (!Array.isArray(obj.steps) || obj.steps.length === 0) return null;
  const steps: ExplainStep[] = obj.steps
    .filter((s): s is ExplainStep => Boolean(s && typeof s.t === 'string' && typeof s.d === 'string'))
    .map((s) => ({
      t: s.t.trim(),
      d: s.d.trim(),
      cap: typeof s.cap === 'string' ? s.cap.trim() : undefined,
      dur: typeof s.dur === 'number' && s.dur >= 2 && s.dur <= 15 ? s.dur : undefined,
    }));
  if (steps.length === 0) return null;
  const type = obj.type === 'choice' || obj.type === 'fill' || obj.type === 'solve' ? obj.type : 'solve';
  return {
    version: 1,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : '错题讲解',
    type,
    topic: typeof obj.topic === 'string' ? obj.topic.trim() : '',
    summary: typeof obj.summary === 'string' ? obj.summary.trim() : '',
    diagnosis: typeof obj.diagnosis === 'string' ? obj.diagnosis.trim() : undefined,
    textbook_ref: typeof obj.textbook_ref === 'string' ? obj.textbook_ref.trim() : undefined,
    stem: typeof obj.stem === 'string' ? obj.stem.trim() : '',
    ans: typeof obj.ans === 'string' ? obj.ans.trim() : '',
    steps,
    visual: sanitizeExplainVisual(obj.visual),
    isMock: Boolean(obj.isMock),
  };
}

/** 解析讲解任务结果；若为旧版纯文本则返回 null（由页面降级展示）。 */
export function parseExplainPage(result: string): ExplainPageData | null {
  try {
    return sanitizeExplainPage(JSON.parse(result));
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** 未登录时由 AuthProvider 注册的回调，用于跳回登录页。 */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (json !== undefined) headers.set('content-type', 'application/json');
  const res = await fetch(`/api${path}`, {
    ...rest,
    headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized?.();
    throw new ApiError((data as { error?: string }).error ?? `请求失败（${res.status}）`, res.status);
  }
  return data as T;
}

export const imageUrl = (id: number) => `/api/images/${id}`;
export const candidateImageUrl = (paperId: number, cid: number, variant: 'sub' | 'parent' = 'sub') =>
  `/api/papers/${paperId}/candidates/${cid}/image${variant === 'parent' ? '?variant=parent' : ''}`;

export function formatDate(s: string) {
  // D1 的 datetime('now') 是 UTC，不带时区
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}
