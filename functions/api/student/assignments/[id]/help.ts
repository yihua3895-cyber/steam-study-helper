import { error, json, readJson, requireUser, str, type Handler } from '../../../../../server/lib';
import { ensureLearningOnMistake } from '../../../../../server/archive';
import { bumpPendingL1AndMaybeConsolidate } from '../../../../../server/memory';
import { setKnowledgePoints } from '../../../../../server/mistakes';
import {
  HELP_DEPTH_RANK,
  runAssignmentAiHelp,
  type AiMode,
  type HelpActionType,
} from '../../../../../server/teacher';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestPost: Handler = async ({ request, env, data, params }) => {
  const user = requireUser(data);
  const assignmentId = idOf(params.id);
  if (!Number.isInteger(assignmentId) || assignmentId <= 0) return error('无效的作业 ID');

  const assignment = await env.DB.prepare(
    `SELECT a.id, a.title, a.ai_mode, a.allow_full_solution
     FROM assignments a
     JOIN class_members cm ON cm.class_id = a.class_id AND cm.student_id = ?
     WHERE a.id = ? AND a.status = 'published'`,
  )
    .bind(user.id, assignmentId)
    .first<{ id: number; title: string; ai_mode: AiMode; allow_full_solution: number }>();
  if (!assignment) return error('未找到该作业或无权限', 404);

  const body =
    (await readJson<{
      question_id?: number;
      action?: HelpActionType;
      message?: string;
    }>(request)) ?? {};

  const questionId = Number(body.question_id);
  const action = body.action;
  if (!Number.isInteger(questionId) || questionId <= 0) return error('请指定有效的题目');
  if (!action || !['hint', 'guided_chat', 'full_solution', 'mistake_saved'].includes(action)) {
    return error('不支持的求助类型');
  }

  const question = await env.DB.prepare(
    `SELECT * FROM assignment_questions WHERE id = ? AND assignment_id = ?`,
  )
    .bind(questionId, assignmentId)
    .first<{
      id: number;
      label: string;
      stem: string;
      answer: string;
      solution: string;
      hint: string;
      kp_id: number | null;
    }>();
  if (!question) return error('未找到该题目', 404);

  const restricted = assignment.allow_full_solution === 0 && assignment.ai_mode === 'guided';
  if (action === 'full_solution' && restricted) {
    return error('老师已为本次作业关闭「直接看完整解析」，请通过「问 AI 思路」或留言给老师获取指导', 403);
  }

  // 查找或创建本生在这道题的求助记录
  let log = await env.DB.prepare(
    `SELECT * FROM assignment_help_logs
     WHERE assignment_id = ? AND question_id = ? AND student_id = ?
     ORDER BY id DESC LIMIT 1`,
  )
    .bind(assignmentId, questionId, user.id)
    .first<{
      id: number;
      action_type: HelpActionType;
      turn_count: number;
      summary: string;
      mistake_id: number | null;
    }>();

  if (!log) {
    const ins = await env.DB.prepare(
      `INSERT INTO assignment_help_logs
       (assignment_id, question_id, student_id, action_type, channel, turn_count, summary)
       VALUES (?, ?, ?, ?, 'direct', 1, ?)`,
    )
      .bind(
        assignmentId,
        questionId,
        user.id,
        action,
        action === 'hint'
          ? '查看了思路提示'
          : action === 'full_solution'
            ? '查看了完整解析'
            : action === 'mistake_saved'
              ? '标记不会并收入错题本'
              : '向 AI 发起了思路求助',
      )
      .run();
    log = {
      id: Number(ins.meta.last_row_id),
      action_type: action,
      turn_count: 1,
      summary: '',
      mistake_id: null,
    };
  } else {
    const nextAction: HelpActionType =
      HELP_DEPTH_RANK[action] > HELP_DEPTH_RANK[log.action_type] ? action : log.action_type;
    const nextTurns = action === 'guided_chat' ? log.turn_count + 1 : log.turn_count;
    await env.DB.prepare(
      `UPDATE assignment_help_logs
       SET action_type = ?, turn_count = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
      .bind(nextAction, nextTurns, log.id)
      .run();
    log.action_type = nextAction;
    log.turn_count = nextTurns;
  }

  if (action === 'hint') {
    return json({
      help_log_id: log.id,
      action_type: log.action_type,
      hint: question.hint || '先标出题目的定义域与边界限制，再寻找核心等价转化。',
    });
  }

  if (action === 'full_solution') {
    if (!log.summary || log.summary === '查看了思路提示') {
      await env.DB.prepare(
        `UPDATE assignment_help_logs SET summary = ?, updated_at = datetime('now') WHERE id = ?`,
      )
        .bind('查看了完整解析与标准答案', log.id)
        .run();
    }
    return json({
      help_log_id: log.id,
      action_type: log.action_type,
      answer: question.answer,
      solution: question.solution || '老师暂未附详细解析，可以点击「问 AI 思路」或留言给老师。',
    });
  }

  if (action === 'mistake_saved') {
    let mistakeId = log.mistake_id;
    if (!mistakeId) {
      const mRes = await env.DB.prepare(
        `INSERT INTO mistakes (user_id, source, stem, my_answer, correct_answer, error_causes, error_note, correction, status)
         VALUES (?, ?, ?, '', ?, '["方法不会"]', ?, ?, 'todo')`,
      )
        .bind(
          user.id,
          `${assignment.title} ${question.label}`.slice(0, 120),
          question.stem,
          restricted ? '' : question.answer || '',
          log.summary || '作业中遇到卡壳，从班级作业一键收入错题本',
          restricted ? '' : question.solution || '',
        )
        .run();
      mistakeId = Number(mRes.meta.last_row_id);
      const kpIds = question.kp_id ? [question.kp_id] : [];
      if (kpIds.length > 0) await setKnowledgePoints(env, mistakeId, kpIds);
      await ensureLearningOnMistake(env, user.id, mistakeId, kpIds, `${assignment.title} ${question.label}`);
      await bumpPendingL1AndMaybeConsolidate(env, user.id);

      await env.DB.prepare(
        `UPDATE assignment_help_logs SET mistake_id = ?, updated_at = datetime('now') WHERE id = ?`,
      )
        .bind(mistakeId, log.id)
        .run();
    }
    return json({
      help_log_id: log.id,
      action_type: log.action_type,
      mistake_id: mistakeId,
      answer: question.answer,
      solution: question.solution,
    });
  }

  // guided_chat: 与 AI 多轮对话并保留上下文
  const userMessage = str(body.message, 1500).trim();
  if (!userMessage) return error('请输入你的困惑或当前思路');

  const histRes = await env.DB.prepare(
    `SELECT role, content FROM assignment_help_messages WHERE help_log_id = ? ORDER BY id`,
  )
    .bind(log.id)
    .all<{ role: 'user' | 'assistant'; content: string }>();

  const ai = await runAssignmentAiHelp(env, {
    assignmentTitle: assignment.title,
    aiMode: assignment.ai_mode,
    questionStem: question.stem,
    questionHint: question.hint,
    questionSolution: restricted ? '' : question.solution,
    kpId: question.kp_id,
    history: histRes.results,
    userMessage,
  });

  await env.DB.batch([
    env.DB.prepare(`INSERT INTO assignment_help_messages (help_log_id, role, content) VALUES (?, 'user', ?)`).bind(
      log.id,
      userMessage,
    ),
    env.DB.prepare(`INSERT INTO assignment_help_messages (help_log_id, role, content) VALUES (?, 'assistant', ?)`).bind(
      log.id,
      ai.reply,
    ),
    env.DB.prepare(
      `UPDATE assignment_help_logs SET summary = ?, updated_at = datetime('now') WHERE id = ?`,
    ).bind(ai.summary, log.id),
  ]);

  const updatedHist = await env.DB.prepare(
    `SELECT id, role, content, created_at FROM assignment_help_messages WHERE help_log_id = ? ORDER BY id`,
  )
    .bind(log.id)
    .all();

  return json({
    help_log_id: log.id,
    action_type: log.action_type,
    reply: ai.reply,
    summary: ai.summary,
    is_mock: ai.is_mock,
    messages: updatedHist.results,
  });
};
