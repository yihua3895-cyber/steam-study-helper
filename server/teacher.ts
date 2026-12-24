import { str, type Env } from './lib';
import { callLlmJson, resolveLlmConfig } from './deepseek';
import { listKnowledgePoints } from './mistakes';
import { formatTextbookPrompt, getTextbookForKps } from './textbook';

export type AiMode = 'guided' | 'open';
export type SourceFormat = 'manual' | 'image' | 'docx' | 'pdf' | 'text' | 'exam';
export type Difficulty = 'basic' | 'medium' | 'hard';
export type HelpActionType = 'hint' | 'guided_chat' | 'full_solution' | 'mistake_saved';
export type HelpChannel = 'direct' | 'auto_match';

export const HELP_DEPTH_RANK: Record<HelpActionType, number> = {
  hint: 1,
  guided_chat: 2,
  full_solution: 3,
  mistake_saved: 4,
};

export interface ParsedQuestionDraft {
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

export async function validKnowledgePoints(env: Env, questions: { kp_id?: number | null }[]) {
  const ids = new Set((await listKnowledgePoints(env)).map(k => k.id));
  return questions.every(q => q.kp_id == null || ids.has(Number(q.kp_id)));
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

const KP_KEYWORD_RULES: { kpId: number; words: string[] }[] = [
  { kpId: 14, words: ['分式不等式', '分母', '\\frac{x', '\\dfrac{x', '/(x'] },
  { kpId: 5, words: ['子集', '\\subseteq', '空集', '包含于', '含参集合'] },
  { kpId: 11, words: ['互异性', '元素与集合', '\\in'] },
  { kpId: 12, words: ['交集', '并集', '补集', '\\cap', '\\cup'] },
  { kpId: 6, words: ['容斥', '三类', '至少参加'] },
  { kpId: 7, words: ['充分', '必要', '充要'] },
  { kpId: 13, words: ['全称', '存在量词', '命题的否定', '\\forall', '\\exists'] },
  { kpId: 10, words: ['反例', '假命题'] },
  { kpId: 3, words: ['分居', '两侧', '一个根小于', '一个根大于', '根的分布'] },
  { kpId: 4, words: ['韦达', '倒数和', 'x_1+x_2', '两不等实根'] },
  { kpId: 15, words: ['含参一元二次', '分类讨论', 'ax^2'] },
  { kpId: 16, words: ['恒成立', '区间恒成立'] },
  { kpId: 8, words: ['绝对值', '|x'] },
  { kpId: 9, words: ['基本不等式', '均值不等式', '最小值', '对勾', '9/x', '\\frac{9}{x}', '\\dfrac{9}{x}', '\\frac{4}{x}', '\\dfrac{4}{x}'] },
  { kpId: 17, words: ['1的代换', '条件最值', 'a+b='] },
  { kpId: 18, words: ['对勾函数', '等号取不到'] },
  { kpId: 1, words: ['换底', '\\log_2', '\\log_3', '\\lg'] },
  { kpId: 23, words: ['分数指数', '根式', '化简求值'] },
  { kpId: 2, words: ['幂函数', '第一象限'] },
  { kpId: 24, words: ['比较大小', '大小关系', '指数函数'] },
  { kpId: 29, words: ['对数不等式', '真数', '\\log_{\\frac{1}{2}}', '\\log_'] },
  { kpId: 19, words: ['定义域', '\\ln(', '\\sqrt{'] },
  { kpId: 20, words: ['单调递增', '单调递减', '单调区间', '同增异减'] },
  { kpId: 21, words: ['奇偶性', '奇函数', '偶函数'] },
  { kpId: 22, words: ['抽象函数'] },
  { kpId: 25, words: ['零点', '二分法'] },
  { kpId: 26, words: ['方程根的个数', '图像交点'] },
  { kpId: 30, words: ['反函数', 'f^{-1}'] },
];

export function guessKpIdFromText(text: string): number | null {
  if (text.includes('反函数')) return 30;
  const lower = text.toLowerCase();
  let bestKp: number | null = null;
  let bestScore = 0;
  for (const rule of KP_KEYWORD_RULES) {
    let score = 0;
    for (const w of rule.words) {
      if (lower.includes(w.toLowerCase())) score += w.length >= 4 ? 2 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestKp = rule.kpId;
    }
  }
  return bestKp;
}

/** 确定性本地拆题兜底：支持中文/英文编号、自动剥离「答案：」「解析：」「提示：」并匹配沪教版知识点。 */
export function fallbackSplitQuestions(rawText: string): ParsedQuestionDraft[] {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!normalized) return [];

  // 先尝试分离文末集中参考答案区
  let bodyText = normalized;
  let globalAnswerMap = new Map<number, string>();
  const globalAnsMatch = normalized.match(/\n(?:#+\s*)?(?:参考答案|标准答案|答案与解析|参考答案与解析)\s*[:：]?\s*\n([\s\S]+)$/);
  if (globalAnsMatch && globalAnsMatch.index !== undefined) {
    bodyText = normalized.slice(0, globalAnsMatch.index).trim();
    const ansSection = globalAnsMatch[1];
    const ansBlocks = ansSection.split(/(?=^(?:\d+[.、)）]|第\s*\d+\s*题))/m).map((s) => s.trim()).filter(Boolean);
    for (const blk of ansBlocks) {
      const m = blk.match(/^(?:第\s*)?(\d+)(?:\s*题|[.、)）])\s*([\s\S]*)$/);
      if (m) globalAnswerMap.set(Number(m[1]), m[2].trim());
    }
  }

  // 按题号切分
  const lines = bodyText.split('\n');
  const blocks: { label: string; lines: string[] }[] = [];
  const qStartRe = /^(?:#+\s*)?(?:(第\s*\d+\s*题)|(\d+)\s*[.、．)）]|【\s*题\s*\d+\s*】)\s*(.*)$/;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (blocks.length > 0) blocks[blocks.length - 1].lines.push('');
      continue;
    }
    // 跳过大标题/说明行
    if (blocks.length === 0 && /^(?:#\s+|高一|沪教版|班级|姓名|说明|注意事项|一、|二、|三、)/.test(trimmed)) {
      continue;
    }
    const m = trimmed.match(qStartRe);
    if (m) {
      const numLabel = m[1] ? m[1].replace(/\s+/g, '') : `第${m[2] || blocks.length + 1}题`;
      blocks.push({ label: numLabel, lines: [m[3] || ''] });
    } else if (blocks.length > 0) {
      blocks[blocks.length - 1].lines.push(trimmed);
    } else {
      blocks.push({ label: '第1题', lines: [trimmed] });
    }
  }

  const parsed: ParsedQuestionDraft[] = [];
  blocks.forEach((b, idx) => {
    const full = b.lines.join('\n').trim();
    if (!full || full.length < 3) return;

    let stem = full;
    let answer = '';
    let solution = '';
    let hint = '';

    const solMatch = stem.match(/(?:^|\n)\s*(?:【?解析】?|【?解答】?|思路解析)\s*[:：]?\s*([\s\S]*)$/);
    if (solMatch && solMatch.index !== undefined) {
      solution = solMatch[1].trim();
      stem = stem.slice(0, solMatch.index).trim();
    }

    const ansMatch = stem.match(/(?:^|\n)\s*(?:【?参考答案】?|【?答案】?)\s*[:：]?\s*([\s\S]*)$/);
    if (ansMatch && ansMatch.index !== undefined) {
      answer = ansMatch[1].trim();
      stem = stem.slice(0, ansMatch.index).trim();
    }

    const hintMatch = stem.match(/(?:^|\n)\s*(?:【?提示】?|【?思路提示】?)\s*[:：]?\s*([\s\S]*)$/);
    if (hintMatch && hintMatch.index !== undefined) {
      hint = hintMatch[1].trim();
      stem = stem.slice(0, hintMatch.index).trim();
    }

    const seqNo = parsed.length + 1;
    if (!answer && globalAnswerMap.has(seqNo)) {
      const g = globalAnswerMap.get(seqNo)!;
      const gSol = g.match(/(?:解析|解答)\s*[:：]\s*([\s\S]*)$/);
      if (gSol && gSol.index !== undefined) {
        answer = g.slice(0, gSol.index).replace(/^(?:答案|参考答案)\s*[:：]?\s*/, '').trim();
        if (!solution) solution = gSol[1].trim();
      } else {
        answer = g;
      }
    }

    const kpId = guessKpIdFromText(stem) ?? guessKpIdFromText(solution);
    parsed.push({
      seq_no: seqNo,
      label: b.label || `第${seqNo}题`,
      stem: stem.trim(),
      answer: answer.trim(),
      solution: solution.trim(),
      hint: hint.trim() || '先审清题目隐含定义域与边界条件，再逐步等价转化。',
      kp_id: kpId,
      difficulty: stem.length > 90 || /分类|含参|反函数|恒成立/.test(stem) ? 'medium' : 'basic',
      intent_note: '',
    });
  });

  return parsed.slice(0, 40);
}

/** 将老师上传的电子版作业文本（.docx/.pdf/.md/.txt/粘贴）结构化拆题，自动分离答案并匹配沪教版知识点。 */
export async function parseQuestionsFromText(
  env: Env,
  opts: { text: string; filename?: string; sourceFormat?: SourceFormat },
): Promise<{ title_suggestion: string; questions: ParsedQuestionDraft[]; used_ai: boolean }> {
  const cleanText = str(opts.text, 30000).trim();
  const baseTitle = (opts.filename || '')
    .replace(/\.(docx|pdf|md|txt|tex)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  if (!cleanText) {
    return { title_suggestion: baseTitle || '新数学作业', questions: [], used_ai: false };
  }

  const kps = await listKnowledgePoints(env);
  const kpMenu = kps.map((k) => `${k.id}: [${k.section_code} ${k.section_name}] ${k.name}`).join('\n');
  const validKpIds = new Set(kps.map((k) => k.id));

  try {
    const llm = await callLlmJson<{
      title?: string;
      questions?: {
        label?: string;
        stem?: string;
        answer?: string;
        solution?: string;
        hint?: string;
        kp_id?: number | null;
        difficulty?: string;
        intent_note?: string;
      }[];
    }>(env, {
      temperature: 0.15,
      maxTokens: 3200,
      messages: [
        {
          role: 'system',
          content: [
            '你是高中数学作业电子卷结构化解析助手（沪教版《必修第一册》）。',
            '任务：将老师导入的电子版作业原文拆分为逐道题目，规范化数学公式为 LaTeX（行内用 $...$），严格分离「题干 stem」与「参考答案 answer / 解析 solution」（绝对不能把答案留在题干里！）。',
            '为每道题从下方沪教版知识点列表中选择最匹配的 kp_id（若无合适填 null），补一句简短不剧透的启发提示 hint，以及难度 basic/medium/hard。',
            '必须严格返回 JSON：{"title":"建议作业标题","questions":[{"label":"第1题","stem":"...","answer":"...","solution":"...","hint":"...","kp_id":14,"difficulty":"medium","intent_note":"一句话考察重点"}]}',
            '可选沪教版知识点：\n' + kpMenu,
          ].join('\n'),
        },
        {
          role: 'user',
          content: `文件名：${opts.filename || '粘贴文本'}\n\n作业原文：\n${cleanText.slice(0, 14000)}`,
        },
      ],
    });

    if (llm && Array.isArray(llm.questions) && llm.questions.length > 0) {
      const questions: ParsedQuestionDraft[] = llm.questions
        .filter((q) => typeof q?.stem === 'string' && q.stem.trim().length > 0)
        .slice(0, 40)
        .map((q, idx) => {
          const kpNum = Number(q.kp_id);
          const kpId = Number.isInteger(kpNum) && validKpIds.has(kpNum) ? kpNum : guessKpIdFromText(q.stem || '');
          const diff: Difficulty =
            q.difficulty === 'basic' || q.difficulty === 'hard' || q.difficulty === 'medium' ? q.difficulty : 'medium';
          return {
            seq_no: idx + 1,
            label: str(q.label, 30).trim() || `第${idx + 1}题`,
            stem: str(q.stem, 4000).trim(),
            answer: str(q.answer, 2000).trim(),
            solution: str(q.solution, 4000).trim(),
            hint: str(q.hint, 500).trim() || '先明确已知条件与定义域约束，再选择核心转化策略。',
            kp_id: kpId,
            difficulty: diff,
            intent_note: str(q.intent_note, 200).trim(),
          };
        });
      if (questions.length > 0) {
        return {
          title_suggestion: str(llm.title, 100).trim() || baseTitle || '新数学作业',
          questions,
          used_ai: true,
        };
      }
    }
  } catch (err) {
    console.warn('parseQuestionsFromText LLM fallback:', err);
  }

  const fallback = fallbackSplitQuestions(cleanText);
  return {
    title_suggestion: baseTitle || '新数学作业',
    questions: fallback,
    used_ai: false,
  };
}

/** 规范化数学文本并提取字符二元组集合，用于拍照录题与班级近期作业的自动撞库匹配。 */
function mathBigrams(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/\\dfrac/g, '\\frac')
    .replace(/\\left|\\right|\\cdot|\\,|\\;|\\!/g, '')
    .replace(/[\s$"'`「」【】（）()，。、；：！？?!]/g, '');
  const set = new Set<string>();
  if (cleaned.length < 2) {
    if (cleaned) set.add(cleaned);
    return set;
  }
  for (let i = 0; i < cleaned.length - 1; i++) {
    set.add(cleaned.slice(i, i + 2));
  }
  return set;
}

export function stemSimilarity(a: string, b: string): { score: number; overlap: number } {
  const sa = mathBigrams(a);
  const sb = mathBigrams(b);
  if (sa.size === 0 || sb.size === 0) return { score: 0, overlap: 0 };
  let overlap = 0;
  for (const tok of sa) {
    if (sb.has(tok)) overlap++;
  }
  const dice = (2 * overlap) / (sa.size + sb.size);
  return { score: dice, overlap };
}

/** 学生在拍照录题/错题本中录入错题时，自动扫描其所在班级近 14 天作业并静默归因（channel='auto_match'）。 */
export async function matchMistakeToAssignments(
  env: Env,
  studentId: number,
  stem: string,
  mistakeId: number,
): Promise<{ matched: boolean; assignment_id?: number; question_id?: number; assignment_title?: string; label?: string }> {
  const cleanStem = (stem || '').trim();
  if (cleanStem.length < 8) return { matched: false };

  try {
    const { results } = await env.DB.prepare(
      `SELECT aq.id AS question_id, aq.assignment_id, aq.label, aq.stem, a.title AS assignment_title
       FROM assignment_questions aq
       JOIN assignments a ON a.id = aq.assignment_id
       JOIN class_members cm ON cm.class_id = a.class_id AND cm.student_id = ?
       WHERE a.status = 'published' AND a.created_at >= datetime('now', '-14 days')
       ORDER BY a.created_at DESC LIMIT 120`,
    )
      .bind(studentId)
      .all<{
        question_id: number;
        assignment_id: number;
        label: string;
        stem: string;
        assignment_title: string;
      }>();

    let best: (typeof results)[number] | null = null;
    // 静默归因只接受排版差异，保留数字、大小写、括号与运算符。
    const normalize = (value: string) => value.normalize('NFKC')
      .replace(/^\s*(?:第\s*\d+\s*题|\d+[、.](?!\d))\s*/, '')
      .replace(/\\dfrac/g, '\\frac')
      .replace(/\\(?:left|right)\b|[\s$]/g, '')
      .replace(/[。.]$/, '');
    const key = normalize(cleanStem);
    if (key.length < 8) return { matched: false };

    for (const row of results) {
      if (normalize(row.stem) !== key) continue;
      if (best) return { matched: false };
      best = row;
    }

    if (!best) return { matched: false };

    const existing = await env.DB.prepare(
      `SELECT id, action_type FROM assignment_help_logs
       WHERE assignment_id = ? AND question_id = ? AND student_id = ?
       ORDER BY id DESC LIMIT 1`,
    )
      .bind(best.assignment_id, best.question_id, studentId)
      .first<{ id: number; action_type: HelpActionType }>();

    if (existing) {
      const nextAction =
        HELP_DEPTH_RANK[existing.action_type] >= HELP_DEPTH_RANK.mistake_saved ? existing.action_type : 'mistake_saved';
      await env.DB.prepare(
        `UPDATE assignment_help_logs
         SET action_type = ?, mistake_id = COALESCE(mistake_id, ?), updated_at = datetime('now')
         WHERE id = ?`,
      )
        .bind(nextAction, mistakeId, existing.id)
        .run();
    } else {
      await env.DB.prepare(
        `INSERT INTO assignment_help_logs
         (assignment_id, question_id, student_id, action_type, channel, turn_count, summary, mistake_id)
         VALUES (?, ?, ?, 'mistake_saved', 'auto_match', 1, ?, ?)`,
      )
        .bind(
          best.assignment_id,
          best.question_id,
          studentId,
          `通过拍照/错题本录题自动匹配到《${best.assignment_title}》${best.label}`,
          mistakeId,
        )
        .run();
    }

    return {
      matched: true,
      assignment_id: best.assignment_id,
      question_id: best.question_id,
      assignment_title: best.assignment_title,
      label: best.label,
    };
  } catch (err) {
    console.warn('matchMistakeToAssignments error:', err);
    return { matched: false };
  }
}

/** 学生在作业内向 AI 求助（受老师设置的 ai_mode 护栏控制）。 */
export async function runAssignmentAiHelp(
  env: Env,
  opts: {
    assignmentTitle: string;
    aiMode: AiMode;
    questionStem: string;
    questionHint: string;
    questionSolution: string;
    kpId: number | null;
    history: { role: 'user' | 'assistant'; content: string }[];
    userMessage: string;
  },
): Promise<{ reply: string; summary: string; is_mock: boolean }> {
  const textbookEntries = opts.kpId ? await getTextbookForKps(env, [opts.kpId]) : [];
  const textbookBlock = formatTextbookPrompt(textbookEntries);
  const modeRule =
    opts.aiMode === 'guided'
      ? '【老师已开启苏格拉底引导模式】绝对不要直接写出最终答案或完整解题步骤！请先肯定学生已有的思考，然后指出最关键的一处漏点/切入点，并给 1 个引导性小问题帮助学生自己推导出下一步。'
      : '【老师允许完整解析模式】请结合沪教版教材清晰分步讲透本题思路、易错边界与最终结果。';

  const cfg = resolveLlmConfig(env);
  if (cfg.apiKey) {
    try {
      const llm = await callLlmJson<{ reply?: string; summary?: string }>(env, {
        temperature: 0.3,
        maxTokens: 900,
        messages: [
          {
            role: 'system',
            content: [
              '你是「steam学习助手」作业辅导助教，严格依据沪教版《普通高中教科书·数学 必修第一册》（2020 版）为学生答疑（严禁使用导数等超纲方法）。',
              modeRule,
              textbookBlock,
              `【当前作业】${opts.assignmentTitle}`,
              `【题目】${opts.questionStem}`,
              opts.questionHint ? `【参考启发】${opts.questionHint}` : '',
              opts.questionSolution ? `【教师参考解析（仅用于校验思路，引导模式下严禁泄露答案）】${opts.questionSolution}` : '',
              '请严格返回 JSON：{"reply":"给学生的回复（2~4句，公式用 $...$ 表示）","summary":"给老师看的一句话卡点摘要（25字以内，客观描述学生卡在哪一步）"}',
            ]
              .filter(Boolean)
              .join('\n\n'),
          },
          ...opts.history.slice(-8),
          { role: 'user', content: opts.userMessage },
        ],
      });
      if (llm?.reply?.trim()) {
        return {
          reply: llm.reply.trim(),
          summary: str(llm.summary, 120).trim() || str(opts.userMessage, 60).trim(),
          is_mock: false,
        };
      }
    } catch (err) {
      console.warn('runAssignmentAiHelp fallback:', err);
    }
  }

  // 本地离线模拟模式：结合题目提示与沪教版教材给出逼真引导回复
  const refTag =
    textbookEntries.length > 0
      ? `（对应沪教版《必修第一册》${textbookEntries[0].section_code} ${textbookEntries[0].section_name}）`
      : '';
  const hintLine = opts.questionHint || '先检查题目的定义域、分母不为 0 或分类讨论的边界条件。';
  const reply =
    opts.aiMode === 'guided'
      ? `你的提问很关键${refTag}！老师设置了**苏格拉底引导模式**，我先不直接剧透答案：\n\n1. **切入提示**：${hintLine}\n2. **请你先试试这一步**：把你刚刚卡住的地方按这条约束重新列一个条件，告诉我你得到的结果是什么？（如果还是没弄明白，可以点下方「还是没懂 · 留言给老师」，我会把这段对话一并转给老师。）`
      : `为你梳理本题核心思路${refTag}：\n\n- **切入提示**：${hintLine}\n- **参考解析**：${opts.questionSolution || '按等价转化并检验边界条件即可求解。'}`;

  return {
    reply,
    summary: `围绕「${str(opts.userMessage, 28).trim()}」发起思路求助`,
    is_mock: true,
  };
}

/** 聚合单次作业的完整学情统计、题号热力榜、学生×题号矩阵与重点关注学生。 */
export async function buildAssignmentStats(env: Env, teacherId: number, assignmentId: number) {
  const assignment = await env.DB.prepare(
    `SELECT a.*, c.name AS class_name, c.invite_code
     FROM assignments a
     JOIN classes c ON c.id = a.class_id
     WHERE a.id = ? AND a.teacher_id = ?`,
  )
    .bind(assignmentId, teacherId)
    .first<Record<string, unknown>>();
  if (!assignment) return null;

  const [questionsRes, studentsRes, logsRes, insightsRes, msgsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT aq.*, k.chapter, k.section_code, k.section_name, k.name AS kp_name
       FROM assignment_questions aq
       LEFT JOIN knowledge_points k ON k.id = aq.kp_id
       WHERE aq.assignment_id = ?
       ORDER BY aq.seq_no, aq.id`,
    )
      .bind(assignmentId)
      .all<{
        id: number; seq_no: number; kp_id: number | null; kp_name: string | null;
        section_code: string | null; label: string; stem: string; answer: string; solution: string;
      }>(),
    env.DB.prepare(
      `SELECT u.id, u.username, COALESCE(NULLIF(p.nickname, ''), u.username) AS nickname
       FROM class_members cm
       JOIN users u ON u.id = cm.student_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE cm.class_id = ?
       ORDER BY u.id`,
    )
      .bind(assignment.class_id)
      .all<{ id: number; username: string; nickname: string }>(),
    env.DB.prepare(
      `SELECT l.*, COALESCE(NULLIF(p.nickname, ''), u.username) AS student_name
       FROM assignment_help_logs l
       JOIN users u ON u.id = l.student_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE l.assignment_id = ?
       ORDER BY l.updated_at DESC, l.id DESC`,
    )
      .bind(assignmentId)
      .all<{
        id: number;
        assignment_id: number;
        question_id: number;
        student_id: number;
        student_name: string;
        action_type: HelpActionType;
        channel: HelpChannel;
        turn_count: number;
        summary: string;
        mistake_id: number | null;
        created_at: string;
        updated_at: string;
      }>(),
    env.DB.prepare(
      `SELECT id, question_id, summary_json, updated_at
       FROM assignment_ai_insights WHERE assignment_id = ? ORDER BY id DESC`,
    )
      .bind(assignmentId)
      .all<{ id: number; question_id: number | null; summary_json: string; updated_at: string }>(),
    env.DB.prepare(
      `SELECT tm.id, tm.question_id, tm.student_id, tm.student_note, tm.is_anonymous, tm.status,
              tm.teacher_reply, tm.created_at, tm.replied_at,
              COALESCE(NULLIF(p.nickname, ''), u.username) AS student_name
       FROM teacher_messages tm
       JOIN users u ON u.id = tm.student_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE tm.assignment_id = ?
       ORDER BY tm.created_at DESC`,
    )
      .bind(assignmentId)
      .all<Record<string, unknown>>(),
  ]);

  const questions = questionsRes.results;
  const students = studentsRes.results;
  const logs = logsRes.results;
  const totalStudents = students.length;

  // 拉取对话记录以便矩阵下钻展示
  const logIds = logs.map((l) => l.id);
  const msgByLog = new Map<number, { role: string; content: string; created_at: string }[]>();
  if (logIds.length > 0) {
    const chatRes = await env.DB.prepare(
      `SELECT help_log_id, role, content, created_at FROM assignment_help_messages
       WHERE help_log_id IN (SELECT id FROM assignment_help_logs WHERE assignment_id = ?) ORDER BY id`,
    )
      .bind(assignmentId)
      .all<{ help_log_id: number; role: string; content: string; created_at: string }>();
    for (const m of chatRes.results) {
      const arr = msgByLog.get(m.help_log_id) || [];
      arr.push({ role: m.role, content: m.content, created_at: m.created_at });
      msgByLog.set(m.help_log_id, arr);
    }
  }

  // 为每个 (student_id, question_id) 取最深求助状态
  const cellMap = new Map<
    string,
    {
      log_id: number;
      action_type: HelpActionType;
      channel: HelpChannel;
      turn_count: number;
      summary: string;
      updated_at: string;
      messages: { role: string; content: string; created_at: string }[];
    }
  >();

  for (const l of logs) {
    const key = `${l.student_id}:${l.question_id}`;
    const prev = cellMap.get(key);
    if (!prev || HELP_DEPTH_RANK[l.action_type] >= HELP_DEPTH_RANK[prev.action_type]) {
      cellMap.set(key, {
        log_id: l.id,
        action_type: l.action_type,
        channel: l.channel,
        turn_count: l.turn_count,
        summary: l.summary,
        updated_at: l.updated_at,
        messages: msgByLog.get(l.id) || [],
      });
    }
  }

  // 解析已缓存的 AI 诊断
  let overallInsight: Record<string, unknown> | null = null;
  const questionInsights = new Map<number, Record<string, unknown>>();
  for (const ins of insightsRes.results) {
    try {
      const parsed = JSON.parse(ins.summary_json) as Record<string, unknown>;
      parsed.updated_at = ins.updated_at;
      if (ins.question_id === null && !overallInsight) {
        overallInsight = parsed;
      } else if (ins.question_id !== null && !questionInsights.has(ins.question_id)) {
        questionInsights.set(ins.question_id, parsed);
      }
    } catch {
      // ignore malformed cache
    }
  }

  const teacherMsgByQ = new Map<number, Record<string, unknown>[]>();
  for (const m of msgsRes.results) {
    const qid = Number(m.question_id);
    const arr = teacherMsgByQ.get(qid) || [];
    arr.push({
      ...m,
      ...(m.is_anonymous ? { student_id: null, student_name: null } : {}),
      display_student: Number(m.is_anonymous) === 1 ? '匿名同学' : m.student_name,
    });
    teacherMsgByQ.set(qid, arr);
  }

  // 逐题统计
  const questionStats = questions.map((q) => {
    const qid = Number(q.id);
    const depthCounts: Record<HelpActionType, number> = {
      hint: 0,
      guided_chat: 0,
      full_solution: 0,
      mistake_saved: 0,
    };
    let autoMatchCount = 0;
    let totalTurns = 0;
    let helpedStudents = 0;
    const studentDetails: {
      student_id: number;
      student_name: string;
      action_type: HelpActionType;
      channel: HelpChannel;
      turn_count: number;
      summary: string;
      messages: { role: string; content: string; created_at: string }[];
    }[] = [];

    for (const s of students) {
      const cell = cellMap.get(`${s.id}:${qid}`);
      if (!cell) continue;
      helpedStudents++;
      depthCounts[cell.action_type]++;
      if (cell.channel === 'auto_match') autoMatchCount++;
      totalTurns += cell.turn_count;
      studentDetails.push({
        student_id: s.id,
        student_name: s.nickname,
        action_type: cell.action_type,
        channel: cell.channel,
        turn_count: cell.turn_count,
        summary: cell.summary,
        messages: cell.messages,
      });
    }

    const qMsgs = teacherMsgByQ.get(qid) || [];
    const openMsgCount = qMsgs.filter((m) => m.status === 'open').length;
    const classReviewMarked = qMsgs.some((m) => m.status === 'class_review');

    return {
      ...q,
      helped_students: helpedStudents,
      help_rate: totalStudents > 0 ? Math.round((helpedStudents / totalStudents) * 100) : 0,
      avg_turns: helpedStudents > 0 ? Number((totalTurns / helpedStudents).toFixed(1)) : 0,
      depth_counts: depthCounts,
      auto_match_count: autoMatchCount,
      open_message_count: openMsgCount,
      message_count: qMsgs.length,
      class_review_marked: classReviewMarked,
      insight: questionInsights.get(qid) || null,
      student_details: studentDetails,
    };
  });

  // 按求助人数排序得到热力榜
  const heatRanking = [...questionStats].sort((a, b) => b.helped_students - a.helped_students || Number(a.seq_no) - Number(b.seq_no));

  // 学生 × 题号矩阵 + 重点关注学生
  const studentMatrix = students.map((s) => {
    let helpedCount = 0;
    let deepCount = 0;
    const cells = questions.map((q) => {
      const qid = Number(q.id);
      const cell = cellMap.get(`${s.id}:${qid}`);
      if (cell) {
        helpedCount++;
        if (HELP_DEPTH_RANK[cell.action_type] >= 3) deepCount++;
      }
      return {
        question_id: qid,
        label: String(q.label || `第${q.seq_no}题`),
        action_type: cell?.action_type || null,
        channel: cell?.channel || null,
        turn_count: cell?.turn_count || 0,
        summary: cell?.summary || '',
        messages: cell?.messages || [],
      };
    });
    const needsAttention = questions.length > 0 && (helpedCount / questions.length >= 0.5 || deepCount >= 2);
    return {
      student_id: s.id,
      student_name: s.nickname,
      helped_count: helpedCount,
      deep_count: deepCount,
      needs_attention: needsAttention,
      cells,
    };
  });

  const uniqueHelpedStudents = new Set(logs.map((l) => l.student_id)).size;
  const highHeatQuestions = questionStats.filter((q) => q.help_rate >= 40).length;
  const topWeakQ = heatRanking[0];
  const openMessagesTotal = msgsRes.results.filter((m) => m.status === 'open').length;

  return {
    assignment,
    summary: {
      total_students: totalStudents,
      helped_students: uniqueHelpedStudents,
      total_questions: questions.length,
      high_heat_questions: highHeatQuestions,
      auto_match_logs: logs.filter((l) => l.channel === 'auto_match').length,
      open_messages: openMessagesTotal,
      top_weak_kp: topWeakQ
        ? {
            kp_id: topWeakQ.kp_id,
            name: topWeakQ.kp_name || topWeakQ.label,
            section_code: topWeakQ.section_code || '',
            help_rate: topWeakQ.help_rate,
          }
        : null,
    },
    questions: questionStats,
    heat_ranking: heatRanking,
    student_matrix: studentMatrix,
    overall_insight: overallInsight,
    messages: msgsRes.results.map((m) => ({
      ...m,
      ...(m.is_anonymous ? { student_id: null, student_name: null } : {}),
      display_student: Number(m.is_anonymous) === 1 ? '匿名同学' : m.student_name,
    })),
  };
}

/** 生成并缓存 AI 班级共性卡点诊断（整份作业或单题），支持无 Key 离线确定性聚合降级。 */
export async function generateAssignmentInsights(
  env: Env,
  teacherId: number,
  assignmentId: number,
  questionId?: number | null,
): Promise<{ insight: Record<string, unknown>; used_ai: boolean } | null> {
  const stats = await buildAssignmentStats(env, teacherId, assignmentId);
  if (!stats) return null;

  const targetQ = questionId ? stats.questions.find((q) => Number(q.id) === questionId) : null;
  if (questionId && !targetQ) return null;

  const focusKpIds = targetQ
    ? targetQ.kp_id
      ? [Number(targetQ.kp_id)]
      : []
    : stats.heat_ranking
        .slice(0, 4)
        .map((q) => Number(q.kp_id))
        .filter((n) => Number.isInteger(n) && n > 0);
  const textbookEntries = await getTextbookForKps(env, focusKpIds);
  const textbookBlock = formatTextbookPrompt(textbookEntries);

  let insight: Record<string, unknown> | null = null;
  let usedAi = false;

  const cfg = resolveLlmConfig(env);
  if (cfg.apiKey) {
    try {
      if (targetQ) {
        const evidenceLines = targetQ.student_details
          .map(
            (d, i) =>
              `学生${i + 1}（${d.action_type}，${d.turn_count}轮）：${d.summary}${
                d.messages.length > 0
                  ? '；原提问：' +
                    d.messages
                      .filter((m) => m.role === 'user')
                      .map((m) => m.content)
                      .join(' / ')
                  : ''
              }`,
          )
          .join('\n');
        const llm = await callLlmJson<Record<string, unknown>>(env, {
          temperature: 0.2,
          maxTokens: 900,
          messages: [
            {
              role: 'system',
              content:
                '你是高中数学教研分析助手。请把班级学生在这道作业题上的求助记录聚类为 2~3 条共性错因，严格返回 JSON：{"headline":"一句话核心诊断","clusters":[{"pattern":"共性卡点描述","ratio":"约60%","count":3}],"textbook_tip":"对应沪教版教材教学建议"}。' +
                '\n' +
                textbookBlock,
            },
            {
              role: 'user',
              content: `题目（${targetQ.label}）：${targetQ.stem}\n全班求助人数：${targetQ.helped_students}/${stats.summary.total_students}\n学生卡点记录：\n${evidenceLines || '暂无详细对话'}`,
            },
          ],
        });
        if (llm && typeof llm.headline === 'string') {
          insight = llm;
          usedAi = true;
        }
      } else {
        const qSummary = stats.heat_ranking
          .map(
            (q) =>
              `${q.label}（${q.kp_name || '未标知识点'}，求助 ${q.helped_students}/${stats.summary.total_students} 人，${q.help_rate}%）：` +
              q.student_details.map((d) => d.summary).filter(Boolean).slice(0, 5).join('；'),
          )
          .join('\n');
        const llm = await callLlmJson<Record<string, unknown>>(env, {
          temperature: 0.2,
          maxTokens: 1100,
          messages: [
            {
              role: 'system',
              content:
                '你是高中数学教学诊断专家。根据某次作业全班查题/求助记录，输出课前 5 分钟讲评诊断，严格返回 JSON：{"headline":"一句话概括全班共性短板","teaching_focus":["讲评重点1","讲评重点2","讲评重点3"],"suggested_actions":["具体教学行动1","具体教学行动2"]}。' +
                '\n' +
                textbookBlock,
            },
            {
              role: 'user',
              content: `作业：《${stats.assignment.title}》\n班级人数：${stats.summary.total_students}\n各题卡壳情况：\n${qSummary}`,
            },
          ],
        });
        if (llm && typeof llm.headline === 'string') {
          insight = llm;
          usedAi = true;
        }
      }
    } catch (err) {
      console.warn('generateAssignmentInsights fallback:', err);
    }
  }

  // 本地确定性聚合兜底
  if (!insight) {
    if (targetQ) {
      const total = Math.max(1, targetQ.helped_students);
      const deepCount = targetQ.depth_counts.full_solution + targetQ.depth_counts.mistake_saved;
      const chatCount = targetQ.depth_counts.guided_chat;
      const hintCount = targetQ.depth_counts.hint;
      const clusters = [
        deepCount > 0
          ? {
              pattern: `查看完整解析或收入错题本（${targetQ.student_details
                .filter((d) => d.action_type === 'full_solution' || d.action_type === 'mistake_saved')
                .map((d) => d.summary)
                .filter(Boolean)
                .slice(0, 2)
                .join('；') || '核心转化与边界检验失误'}）`,
              ratio: `${Math.round((deepCount / total) * 100)}%`,
              count: deepCount,
            }
          : null,
        chatCount > 0
          ? {
              pattern: `通过苏格拉底追问卡在关键步（${targetQ.student_details
                .filter((d) => d.action_type === 'guided_chat')
                .map((d) => d.summary)
                .filter(Boolean)
                .slice(0, 2)
                .join('；') || '条件转化细节不确定'}）`,
              ratio: `${Math.round((chatCount / total) * 100)}%`,
              count: chatCount,
            }
          : null,
        hintCount > 0
          ? {
              pattern: '仅查看思路提示后即能独立完成，属于轻度卡壳',
              ratio: `${Math.round((hintCount / total) * 100)}%`,
              count: hintCount,
            }
          : null,
      ].filter(Boolean);

      insight = {
        headline: `${targetQ.label}：共 ${targetQ.helped_students}/${stats.summary.total_students} 人求助（${targetQ.help_rate}%），建议课堂针对性点拨边界条件`,
        clusters:
          clusters.length > 0
            ? clusters
            : [{ pattern: '目前暂无学生在这道题触发求助，整体掌握平稳', ratio: '0%', count: 0 }],
        textbook_tip:
          textbookEntries[0]
            ? `回扣沪教版《必修第一册》${textbookEntries[0].section_code} ${textbookEntries[0].section_name}：${textbookEntries[0].scope_guard || textbookEntries[0].title}`
            : '建议结合沪教版教材对应小节定义与范围约束进行讲评。',
      };
    } else {
      const top3 = stats.heat_ranking.filter((q) => q.helped_students > 0).slice(0, 3);
      insight = {
        headline:
          top3.length > 0
            ? `全班求助高度集中在 ${top3.map((q) => q.label).join('、')}，建议课堂优先突破这 ${top3.length} 个薄弱点`
            : '本次作业暂未产生集中卡壳题，学生整体完成平稳',
        teaching_focus:
          top3.length > 0
            ? top3.map(
                (q) =>
                  `${q.label}（${q.kp_name || '综合题'}，${q.helped_students}/${stats.summary.total_students} 人求助，${q.help_rate}%）：${
                    q.student_details
                      .map((d) => d.summary)
                      .filter(Boolean)
                      .slice(0, 2)
                      .join('；') || '多集中在关键转化与隐含条件检验'
                  }`,
              )
            : ['当前各题求助较少，可抽查 1~2 道典型题巩固书写规范'],
        suggested_actions: [
          top3.length > 0
            ? `点击下方「针对本次薄弱点一键出卷」，自动生成针对 ${top3.map((q) => q.label).join('、')} 的 15 分钟随堂巩固卷`
            : '可按沪教版章节自定义生成一份综合周测卷',
          stats.summary.open_messages > 0
            ? `有 ${stats.summary.open_messages} 条学生留言未回复，建议课前在「学生留言箱」一键处理或标为课堂讲评`
            : '继续在作业中保持「苏格拉底引导模式」，追踪后续薄弱点变化',
        ],
      };
    }
  }

  if (questionId) {
    await env.DB.prepare('DELETE FROM assignment_ai_insights WHERE assignment_id = ? AND question_id = ?')
      .bind(assignmentId, questionId)
      .run();
    await env.DB.prepare(
      `INSERT INTO assignment_ai_insights (assignment_id, question_id, summary_json) VALUES (?, ?, ?)`,
    )
      .bind(assignmentId, questionId, JSON.stringify(insight))
      .run();
  } else {
    await env.DB.prepare('DELETE FROM assignment_ai_insights WHERE assignment_id = ? AND question_id IS NULL')
      .bind(assignmentId)
      .run();
    await env.DB.prepare(
      `INSERT INTO assignment_ai_insights (assignment_id, question_id, summary_json) VALUES (?, NULL, ?)`,
    )
      .bind(assignmentId, JSON.stringify(insight))
      .run();
  }

  return { insight: { ...insight, updated_at: new Date().toISOString() }, used_ai: usedAi };
}

/** 班级级沪教版 30 知识点薄弱图谱 + 成员学情摘要。 */
export async function buildClassOverview(env: Env, teacherId: number, classId: number) {
  const cls = await env.DB.prepare('SELECT * FROM classes WHERE id = ? AND teacher_id = ?')
    .bind(classId, teacherId)
    .first<Record<string, unknown>>();
  if (!cls) return null;

  const [studentsRes, kps, helpByKpRes, masteryByKpRes, assignmentsRes, openMsgRow] = await Promise.all([
    env.DB.prepare(
      `SELECT u.id, u.username, COALESCE(NULLIF(p.nickname, ''), u.username) AS nickname, cm.joined_at,
              (SELECT COUNT(*) FROM assignment_help_logs l
               JOIN assignments a ON a.id = l.assignment_id
               WHERE a.class_id = ? AND l.student_id = u.id) AS total_helps,
              (SELECT COUNT(*) FROM teacher_messages tm
               JOIN assignments a ON a.id = tm.assignment_id
               WHERE a.class_id = ? AND tm.student_id = u.id AND tm.status = 'open') AS open_messages
       FROM class_members cm
       JOIN users u ON u.id = cm.student_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE cm.class_id = ?
       ORDER BY total_helps DESC, u.id`,
    )
      .bind(classId, classId, classId)
      .all<Record<string, unknown>>(),
    listKnowledgePoints(env),
    env.DB.prepare(
      `SELECT aq.kp_id, COUNT(DISTINCT l.student_id) AS helped_students, COUNT(l.id) AS help_events,
              SUM(CASE WHEN l.action_type IN ('full_solution','mistake_saved') THEN 1 ELSE 0 END) AS deep_events
       FROM assignment_help_logs l
       JOIN assignment_questions aq ON aq.id = l.question_id
       JOIN assignments a ON a.id = l.assignment_id
       WHERE a.class_id = ? AND aq.kp_id IS NOT NULL
       GROUP BY aq.kp_id`,
    )
      .bind(classId)
      .all<{ kp_id: number; helped_students: number; help_events: number; deep_events: number }>(),
    env.DB.prepare(
      `SELECT m.kp_id,
              SUM(CASE WHEN m.state = 'learning' THEN 1 ELSE 0 END) AS learning_n,
              SUM(CASE WHEN m.state = 'consolidating' THEN 1 ELSE 0 END) AS consolidating_n,
              SUM(CASE WHEN m.state = 'mastered' THEN 1 ELSE 0 END) AS mastered_n
       FROM kp_mastery m
       JOIN class_members cm ON cm.student_id = m.user_id
       WHERE cm.class_id = ?
       GROUP BY m.kp_id`,
    )
      .bind(classId)
      .all<{ kp_id: number; learning_n: number; consolidating_n: number; mastered_n: number }>(),
    env.DB.prepare(
      `SELECT a.id, a.title, a.source_format, a.ai_mode, a.status, a.created_at,
              (SELECT COUNT(*) FROM assignment_questions aq WHERE aq.assignment_id = a.id) AS question_count,
              (SELECT COUNT(DISTINCT l.student_id) FROM assignment_help_logs l WHERE l.assignment_id = a.id) AS helped_students,
              (SELECT COUNT(*) FROM assignment_help_logs l WHERE l.assignment_id = a.id) AS help_events
       FROM assignments a
       WHERE a.class_id = ? AND a.teacher_id = ?
       ORDER BY a.created_at DESC, a.id DESC`,
    )
      .bind(classId, teacherId)
      .all<Record<string, unknown>>(),
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM teacher_messages tm
       JOIN assignments a ON a.id = tm.assignment_id
       WHERE a.class_id = ? AND tm.teacher_id = ? AND tm.status = 'open'`,
    )
      .bind(classId, teacherId)
      .first<{ n: number }>(),
  ]);

  const studentCount = studentsRes.results.length;
  const helpMap = new Map(helpByKpRes.results.map((r) => [r.kp_id, r]));
  const masteryMap = new Map(masteryByKpRes.results.map((r) => [r.kp_id, r]));

  const chapterMap = new Map<
    string,
    {
      chapter: string;
      items: {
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
      }[];
    }
  >();

  const flatWeakness: {
    kp_id: number;
    chapter: string;
    section_code: string;
    name: string;
    helped_students: number;
    learning_n: number;
    weakness_score: number;
  }[] = [];

  for (const kp of kps) {
    const h = helpMap.get(kp.id);
    const m = masteryMap.get(kp.id);
    const helpedStudents = Number(h?.helped_students ?? 0);
    const helpEvents = Number(h?.help_events ?? 0);
    const deepEvents = Number(h?.deep_events ?? 0);
    const learningN = Number(m?.learning_n ?? 0);
    const consolidatingN = Number(m?.consolidating_n ?? 0);
    const masteredN = Number(m?.mastered_n ?? 0);
    // 综合薄弱指数（0~100）：作业查题比例 65% + 班级处于 learning 状态比例 35%
    const denom = Math.max(1, studentCount);
    const weaknessScore = Math.min(
      100,
      Math.round((helpedStudents / denom) * 65 + (learningN / denom) * 35 + Math.min(10, deepEvents * 2)),
    );

    const item = {
      kp_id: kp.id,
      section_code: kp.section_code,
      section_name: kp.section_name,
      name: kp.name,
      helped_students: helpedStudents,
      help_events: helpEvents,
      deep_events: deepEvents,
      learning_n: learningN,
      consolidating_n: consolidatingN,
      mastered_n: masteredN,
      weakness_score: weaknessScore,
    };
    const group = chapterMap.get(kp.chapter) || { chapter: kp.chapter, items: [] };
    group.items.push(item);
    chapterMap.set(kp.chapter, group);
    if (weaknessScore > 0) {
      flatWeakness.push({
        kp_id: kp.id,
        chapter: kp.chapter,
        section_code: kp.section_code,
        name: kp.name,
        helped_students: helpedStudents,
        learning_n: learningN,
        weakness_score: weaknessScore,
      });
    }
  }

  flatWeakness.sort((a, b) => b.weakness_score - a.weakness_score);

  return {
    class_info: cls,
    student_count: studentCount,
    open_messages: Number(openMsgRow?.n ?? 0),
    students: studentsRes.results,
    assignments: assignmentsRes.results,
    top_weak_kps: flatWeakness.slice(0, 6),
    chapters: [...chapterMap.values()],
  };
}

/** 一键出卷子：结合作业薄弱点 / 自定义知识点与沪教版教材防超纲约束生成新变式卷（含离线兜底）。 */
export async function generateExamPaper(
  env: Env,
  teacherId: number,
  opts: {
    class_id?: number | null;
    source_assignment_id?: number | null;
    kp_ids?: number[];
    question_count?: number;
    difficulty?: 'basic' | 'balanced' | 'challenge';
    include_original?: boolean;
    title?: string;
  },
): Promise<{
  id: number;
  title: string;
  subtitle: string;
  questions: GeneratedExamQuestion[];
  used_ai: boolean;
}> {
  const count = Math.max(2, Math.min(12, Math.trunc(Number(opts.question_count)) || 5));
  const diffMode =
    opts.difficulty === 'basic' || opts.difficulty === 'challenge' || opts.difficulty === 'balanced'
      ? opts.difficulty
      : 'balanced';
  const includeOriginal = Boolean(opts.include_original);

  let classId = opts.class_id ? Number(opts.class_id) : null;
  let sourceAssignmentTitle = '';
  const weakContextLines: string[] = [];
  const originalPool: {
    kp_id: number | null;
    label: string;
    stem: string;
    answer: string;
    solution: string;
    help_rate: number;
  }[] = [];
  let focusKpIds: number[] = Array.isArray(opts.kp_ids)
    ? [...new Set(opts.kp_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];

  if (opts.source_assignment_id) {
    const stats = await buildAssignmentStats(env, teacherId, Number(opts.source_assignment_id));
    if (stats) {
      classId = Number(stats.assignment.class_id);
      sourceAssignmentTitle = String(stats.assignment.title);
      for (const q of stats.heat_ranking) {
        if (q.kp_id && !focusKpIds.includes(Number(q.kp_id))) {
          focusKpIds.push(Number(q.kp_id));
        }
        weakContextLines.push(
          `- ${q.label}（知识点 ${q.kp_id || '未知'}: ${q.kp_name || ''}，求助率 ${q.help_rate}%）：原题「${String(q.stem).slice(0, 80)}」；典型卡点：${
            q.student_details
              .map((d) => d.summary)
              .filter(Boolean)
              .slice(0, 2)
              .join('；') || '边界核验'
          }`,
        );
        originalPool.push({
          kp_id: q.kp_id ? Number(q.kp_id) : null,
          label: String(q.label),
          stem: String(q.stem),
          answer: String(q.answer || ''),
          solution: String(q.solution || ''),
          help_rate: q.help_rate,
        });
      }
    }
  }

  if (focusKpIds.length === 0) {
    focusKpIds = [14, 5, 9, 3, 29];
  }

  const kps = await listKnowledgePoints(env);
  const kpMap = new Map(kps.map((k) => [k.id, k]));
  focusKpIds = focusKpIds.filter(id => kpMap.has(id));
  if (!focusKpIds.length) focusKpIds = [...kpMap.keys()].slice(0, 5);
  const selectedKps = focusKpIds
    .map((id) => kpMap.get(id))
    .filter((k): k is NonNullable<typeof k> => Boolean(k));
  const textbookEntries = await getTextbookForKps(env, focusKpIds);
  const textbookBlock = formatTextbookPrompt(textbookEntries);

  const defaultTitle =
    str(opts.title, 100).trim() ||
    (sourceAssignmentTitle
      ? `《${sourceAssignmentTitle}》薄弱点 ${count} 题精准补漏卷`
      : `沪教版必修第一册 · ${count} 题专题巩固小测`);
  const subtitle = sourceAssignmentTitle
    ? `基于《${sourceAssignmentTitle}》班级求助热力数据自动命制 · 严守沪教版《必修第一册》教学范围`
    : '按指定沪教版知识点智能命制 · 严守高一上教学范围（禁用超纲导数）';

  let questions: GeneratedExamQuestion[] = [];
  let usedAi = false;

  const cfg = resolveLlmConfig(env);
  if (cfg.apiKey) {
    try {
      const llm = await callLlmJson<{
        title?: string;
        questions?: {
          kp_id?: number;
          difficulty?: string;
          intent_note?: string;
          stem?: string;
          answer?: string;
          solution?: string;
        }[];
      }>(env, {
        temperature: 0.45,
        maxTokens: 3200,
        messages: [
          {
            role: 'system',
            content: [
              '你是上海高中数学命题教研专家，严格遵循上海教育出版社《普通高中教科书·数学 必修第一册》（2020 版）命题。',
              '【核心铁律】高一上绝对禁止超纲（严禁使用导数、三角函数恒等变换、数列等后续章节知识）。所有数学表达式规范使用 LaTeX（$...$），答案必须经过严密验算保证正确无误。',
              textbookBlock,
              `请命制恰好 ${count} 道题目（难度梯度：${diffMode === 'basic' ? '偏基础巩固' : diffMode === 'challenge' ? '进阶提升' : '基础+中等+压轴均衡'}；${
                includeOriginal ? '允许保留 1 道高频原题复测，其余命制同考点新变式' : '全部命制与原作业数值/形式不同的同考点新变式题'
              }）。`,
              '严格返回 JSON：{"title":"建议试卷标题","questions":[{"kp_id":14,"difficulty":"basic","intent_note":"一句话命题意图（说明针对哪个薄弱点/易错坑）","stem":"完整题干","answer":"简洁标准答案","solution":"清晰分步解析"}]}',
            ].join('\n\n'),
          },
          {
            role: 'user',
            content: [
              `目标知识点：\n${selectedKps.map((k) => `- id=${k.id} [${k.section_code} ${k.section_name}] ${k.name}`).join('\n')}`,
              weakContextLines.length > 0 ? `班级近期作业卡壳实况：\n${weakContextLines.join('\n')}` : '',
            ]
              .filter(Boolean)
              .join('\n\n'),
          },
        ],
      });

      if (llm && Array.isArray(llm.questions) && llm.questions.length > 0) {
        questions = llm.questions
          .filter((q) => typeof q?.stem === 'string' && q.stem.trim().length > 0)
          .slice(0, count)
          .map((q, idx) => {
            const kpId = kpMap.has(Number(q.kp_id)) ? Number(q.kp_id) : focusKpIds[idx % focusKpIds.length] || null;
            const kp = kpId ? kpMap.get(kpId) : null;
            const diff: Difficulty =
              q.difficulty === 'basic' || q.difficulty === 'hard' || q.difficulty === 'medium'
                ? q.difficulty
                : idx === 0
                  ? 'basic'
                  : idx === count - 1
                    ? 'hard'
                    : 'medium';
            return {
              seq_no: idx + 1,
              kp_id: kpId,
              kp_label: kp ? `${kp.section_code} ${kp.section_name}` : '综合',
              difficulty: diff,
              intent_note: str(q.intent_note, 200).trim() || (kp ? `针对「${kp.name}」定向巩固` : '针对薄弱点定向巩固'),
              stem: str(q.stem, 3000).trim(),
              answer: str(q.answer, 1500).trim(),
              solution: str(q.solution, 3000).trim(),
            };
          });
        usedAi = questions.length > 0;
      }
    } catch (err) {
      console.warn('generateExamPaper LLM fallback:', err);
    }
  }

  // 离线 / 无 Key 兜底：从预置高质量变式题库 + 原题变式池按薄弱知识点精准拼装
  if (questions.length < count) {
    const marks = focusKpIds.map(() => '?').join(',');
    const variantRes = await env.DB.prepare(
      `SELECT id, kp_id, title, stem, rubric_json, tier FROM practice_variants
       WHERE user_id IS NULL AND kp_id IN (${marks})
       ORDER BY id`,
    )
      .bind(...focusKpIds)
      .all<{ id: number; kp_id: number; title: string; stem: string; rubric_json: string; tier: string }>();

    const extraRes = await env.DB.prepare(
      `SELECT id, kp_id, title, stem, rubric_json, tier FROM practice_variants
       WHERE user_id IS NULL ORDER BY id LIMIT 25`,
    ).all<{ id: number; kp_id: number; title: string; stem: string; rubric_json: string; tier: string }>();

    const seenStems = new Set(questions.map((q) => q.stem));
    if (!includeOriginal) originalPool.forEach(q => seenStems.add(q.stem));

    if (includeOriginal && originalPool.length > 0 && questions.length < count) {
      const orig = originalPool[0];
      if (!seenStems.has(orig.stem)) {
        seenStems.add(orig.stem);
        const kp = orig.kp_id ? kpMap.get(orig.kp_id) : null;
        questions.push({
          seq_no: questions.length + 1,
          kp_id: orig.kp_id,
          kp_label: kp ? `${kp.section_code} ${kp.section_name}` : '原题复测',
          difficulty: 'medium',
          intent_note: `原题复测：针对《${sourceAssignmentTitle}》${orig.label}（全班 ${orig.help_rate}% 求助）`,
          stem: orig.stem,
          answer: orig.answer,
          solution: orig.solution,
        });
      }
    }

    const candidates = [...variantRes.results, ...extraRes.results];
    for (const v of candidates) {
      if (questions.length >= count) break;
      if (seenStems.has(v.stem)) continue;
      seenStems.add(v.stem);
      let refSolution = '';
      try {
        const rub = JSON.parse(v.rubric_json || '{}') as { reference_solution?: string };
        refSolution = rub.reference_solution || '';
      } catch {
        refSolution = '';
      }
      const kp = kpMap.get(v.kp_id);
      const matchedOrig = originalPool.find((o) => o.kp_id === v.kp_id);
      questions.push({
        seq_no: questions.length + 1,
        kp_id: v.kp_id,
        kp_label: kp ? `${kp.section_code} ${kp.section_name}` : '综合巩固',
        difficulty: v.tier === 'deep' ? 'medium' : 'basic',
        intent_note: matchedOrig
          ? `针对《${sourceAssignmentTitle}》${matchedOrig.label}（${matchedOrig.help_rate}% 求助）：同考点变式强化`
          : `针对沪教版「${kp?.name || v.title}」定向巩固`,
        stem: v.stem,
        answer: refSolution ? refSolution.split(/[，。；]/).pop()?.trim() || '见解析' : '见解析',
        solution: refSolution || `围绕「${kp?.name || v.title}」列出定义域与边界约束后逐步等价转化求解。`,
      });
    }
  }

  // 重新连续编号
  questions = questions.map((q, idx) => ({ ...q, seq_no: idx + 1 }));

  const configJson = JSON.stringify({
    question_count: count,
    difficulty: diffMode,
    include_original: includeOriginal,
    focus_kp_ids: focusKpIds,
  });

  const ins = await env.DB.prepare(
    `INSERT INTO generated_exams (teacher_id, class_id, source_assignment_id, title, subtitle, config_json, questions_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      teacherId,
      classId,
      opts.source_assignment_id ? Number(opts.source_assignment_id) : null,
      defaultTitle,
      subtitle,
      configJson,
      JSON.stringify(questions),
    )
    .run();

  return {
    id: Number(ins.meta.last_row_id),
    title: defaultTitle,
    subtitle,
    questions,
    used_ai: usedAi,
  };
}

/** 试卷单题「换一题」：避开当前卷中已有题干，同考点生成一道新变式。 */
export async function regenerateExamQuestion(
  env: Env,
  teacherId: number,
  examId: number,
  seqNo: number,
): Promise<{ question: GeneratedExamQuestion; questions: GeneratedExamQuestion[]; used_ai: boolean } | null> {
  const row = await env.DB.prepare('SELECT * FROM generated_exams WHERE id = ? AND teacher_id = ?')
    .bind(examId, teacherId)
    .first<{ id: number; questions_json: string }>();
  if (!row) return null;

  let questions: GeneratedExamQuestion[] = [];
  try {
    questions = JSON.parse(row.questions_json || '[]') as GeneratedExamQuestion[];
  } catch {
    return null;
  }
  const idx = questions.findIndex((q) => q.seq_no === seqNo);
  if (idx < 0) return null;

  const target = questions[idx];
  const kps = await listKnowledgePoints(env);
  const kp = target.kp_id ? kps.find((k) => k.id === target.kp_id) : null;
  const textbookEntries = target.kp_id ? await getTextbookForKps(env, [target.kp_id]) : [];
  const textbookBlock = formatTextbookPrompt(textbookEntries);

  let replacement: GeneratedExamQuestion | null = null;
  let usedAi = false;

  const cfg = resolveLlmConfig(env);
  if (cfg.apiKey) {
    try {
      const llm = await callLlmJson<{
        stem?: string;
        answer?: string;
        solution?: string;
        intent_note?: string;
        difficulty?: string;
      }>(env, {
        temperature: 0.6,
        maxTokens: 1000,
        messages: [
          {
            role: 'system',
            content:
              '你是上海高中数学命题老师。请为指定知识点重新命制 1 道与原题不同的全新变式题（严守沪教版《必修第一册》范围，禁用导数）。严格返回 JSON：{"stem":"...","answer":"...","solution":"...","intent_note":"...","difficulty":"basic|medium|hard"}。\n' +
              textbookBlock,
          },
          {
            role: 'user',
            content: `知识点：${kp ? `${kp.section_code} ${kp.section_name} · ${kp.name}` : target.kp_label}\n请避开以下已有题干：\n${questions.map((q) => `- ${q.stem}`).join('\n')}`,
          },
        ],
      });
      if (llm?.stem?.trim() && !questions.some(q => q.stem.trim() === llm.stem?.trim())) {
        replacement = {
          seq_no: seqNo,
          kp_id: target.kp_id,
          kp_label: target.kp_label,
          difficulty:
            llm.difficulty === 'basic' || llm.difficulty === 'hard' || llm.difficulty === 'medium'
              ? llm.difficulty
              : target.difficulty,
          intent_note: str(llm.intent_note, 200).trim() || target.intent_note,
          stem: str(llm.stem, 3000).trim(),
          answer: str(llm.answer, 1500).trim(),
          solution: str(llm.solution, 3000).trim(),
        };
        usedAi = true;
      }
    } catch (err) {
      console.warn('regenerateExamQuestion fallback:', err);
    }
  }

  if (!replacement) {
    const existingStems = new Set(questions.map((q) => q.stem));
    const variants = await env.DB.prepare(
      `SELECT kp_id, title, stem, rubric_json, tier FROM practice_variants
       WHERE user_id IS NULL ORDER BY CASE WHEN kp_id = ? THEN 0 ELSE 1 END, id`,
    )
      .bind(target.kp_id ?? -1)
      .all<{ kp_id: number; title: string; stem: string; rubric_json: string; tier: string }>();

    const pick = variants.results.find((v) => !existingStems.has(v.stem));
    if (pick) {
      let refSol = '';
      try {
        refSol = (JSON.parse(pick.rubric_json || '{}') as { reference_solution?: string }).reference_solution || '';
      } catch {
        refSol = '';
      }
      const pkp = kps.find((k) => k.id === pick.kp_id);
      replacement = {
        seq_no: seqNo,
        kp_id: pick.kp_id,
        kp_label: pkp ? `${pkp.section_code} ${pkp.section_name}` : target.kp_label,
        difficulty: pick.tier === 'deep' ? 'medium' : 'basic',
        intent_note: `换题巩固：${pkp?.name || pick.title}`,
        stem: pick.stem,
        answer: refSol ? refSol.split(/[，。；]/).pop()?.trim() || '见解析' : '见解析',
        solution: refSol || '按定义域与等价变形逐步求解。',
      };
    } else {
      return null;
    }
  }

  questions[idx] = replacement;
  await env.DB.prepare(`UPDATE generated_exams SET questions_json = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(JSON.stringify(questions), examId)
    .run();

  return { question: replacement, questions, used_ai: usedAi };
}
