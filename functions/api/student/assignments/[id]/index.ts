import { error, json, requireUser, type Handler } from '../../../../../server/lib';
import { HELP_DEPTH_RANK, type HelpActionType } from '../../../../../server/teacher';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const user = requireUser(data);
  const id = idOf(params.id);
  if (!Number.isInteger(id) || id <= 0) return error('无效的作业 ID');

  const assignment = await env.DB.prepare(
    `SELECT a.*, c.name AS class_name,
            COALESCE(NULLIF(p.nickname, ''), u.username) AS teacher_name
     FROM assignments a
     JOIN class_members cm ON cm.class_id = a.class_id AND cm.student_id = ?
     JOIN classes c ON c.id = a.class_id
     JOIN users u ON u.id = a.teacher_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE a.id = ? AND a.status = 'published'`,
  )
    .bind(user.id, id)
    .first<Record<string, unknown>>();

  if (!assignment) return error('未找到该班级作业或你尚未加入对应班级', 404);

  const [questionsRes, logsRes, msgsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT aq.id, aq.seq_no, aq.label, aq.stem, aq.answer, aq.solution, aq.hint,
              aq.kp_id, aq.difficulty, aq.crop_r2_key,
              k.chapter, k.section_code, k.section_name, k.name AS kp_name
       FROM assignment_questions aq
       LEFT JOIN knowledge_points k ON k.id = aq.kp_id
       WHERE aq.assignment_id = ?
       ORDER BY aq.seq_no, aq.id`,
    )
      .bind(id)
      .all<Record<string, unknown>>(),
    env.DB.prepare(
      `SELECT * FROM assignment_help_logs
       WHERE assignment_id = ? AND student_id = ?
       ORDER BY id DESC`,
    )
      .bind(id, user.id)
      .all<{
        id: number;
        question_id: number;
        action_type: HelpActionType;
        channel: string;
        turn_count: number;
        summary: string;
        mistake_id: number | null;
        created_at: string;
        updated_at: string;
      }>(),
    env.DB.prepare(
      `SELECT id, question_id, help_log_id, student_note, is_anonymous, status,
              teacher_reply, replied_at, student_read_at, created_at
       FROM teacher_messages
       WHERE assignment_id = ? AND student_id = ?
       ORDER BY created_at DESC`,
    )
      .bind(id, user.id)
      .all<Record<string, unknown>>(),
  ]);

  const logIds = logsRes.results.map((l) => l.id);
  const chatByLog = new Map<number, { id: number; role: string; content: string; created_at: string }[]>();
  if (logIds.length > 0) {
    const marks = logIds.map(() => '?').join(',');
    const chats = await env.DB.prepare(
      `SELECT id, help_log_id, role, content, created_at
       FROM assignment_help_messages
       WHERE help_log_id IN (${marks})
       ORDER BY id`,
    )
      .bind(...logIds)
      .all<{ id: number; help_log_id: number; role: string; content: string; created_at: string }>();
    for (const c of chats.results) {
      const arr = chatByLog.get(c.help_log_id) || [];
      arr.push({ id: c.id, role: c.role, content: c.content, created_at: c.created_at });
      chatByLog.set(c.help_log_id, arr);
    }
  }

  const logByQ = new Map<number, (typeof logsRes.results)[number]>();
  for (const l of logsRes.results) {
    const prev = logByQ.get(l.question_id);
    if (!prev || HELP_DEPTH_RANK[l.action_type] >= HELP_DEPTH_RANK[prev.action_type]) {
      logByQ.set(l.question_id, l);
    }
  }

  const msgsByQ = new Map<number, Record<string, unknown>[]>();
  for (const m of msgsRes.results) {
    const qid = Number(m.question_id);
    const arr = msgsByQ.get(qid) || [];
    arr.push(m);
    msgsByQ.set(qid, arr);
  }

  const isOpenMode = assignment.ai_mode === 'open';
  const questions = questionsRes.results.map((q) => {
    const qid = Number(q.id);
    const myLog = logByQ.get(qid) || null;
    const unlockedSolution =
      isOpenMode ||
      (assignment.allow_full_solution === 1 && myLog && (myLog.action_type === 'full_solution' || myLog.action_type === 'mistake_saved'));
    const unlockedHint = Boolean(myLog);

    return {
      id: qid,
      seq_no: q.seq_no,
      label: q.label,
      stem: q.stem,
      has_image: Boolean(q.crop_r2_key),
      kp_id: q.kp_id,
      chapter: q.chapter,
      section_code: q.section_code,
      section_name: q.section_name,
      kp_name: q.kp_name,
      difficulty: q.difficulty,
      hint: unlockedHint ? q.hint : '',
      has_hint: Boolean(q.hint),
      answer: unlockedSolution ? q.answer : '',
      solution: unlockedSolution ? q.solution : '',
      unlocked_solution: Boolean(unlockedSolution),
      my_help: myLog
        ? {
            id: myLog.id,
            action_type: myLog.action_type,
            channel: myLog.channel,
            turn_count: myLog.turn_count,
            mistake_id: myLog.mistake_id,
            messages: chatByLog.get(myLog.id) || [],
          }
        : null,
      teacher_messages: msgsByQ.get(qid) || [],
    };
  });

  return json({ assignment, questions });
};
