import test from 'node:test';
import assert from 'node:assert/strict';
import { callHandler, createTestEnv, makeRequest } from './helpers/test-env.mjs';

import { onRequestGet as classesGet, onRequestPost as classesPost } from '../functions/api/classes/index.ts';
import { onRequestPost as joinPost } from '../functions/api/classes/join.ts';
import { onRequestGet as classOverviewGet } from '../functions/api/classes/[id]/overview.ts';
import {
  onRequestGet as teacherAssignmentsGet,
  onRequestPost as teacherAssignmentsPost,
} from '../functions/api/teacher/assignments/index.ts';
import { onRequestPost as parsePost } from '../functions/api/teacher/assignments/parse.ts';
import { onRequestGet as assignmentStatsGet } from '../functions/api/teacher/assignments/[id]/index.ts';
import { onRequestPost as insightsPost } from '../functions/api/teacher/assignments/[id]/insights.ts';
import { onRequestGet as teacherMsgsGet } from '../functions/api/teacher/messages/index.ts';
import { onRequestPost as teacherMsgReplyPost } from '../functions/api/teacher/messages/[id]/reply.ts';
import { onRequestPost as examGenPost } from '../functions/api/teacher/exams/generate.ts';
import { onRequestGet as examDetailGet, onRequestPatch as examPatch } from '../functions/api/teacher/exams/[id]/index.ts';
import { onRequestPost as examRegenPost } from '../functions/api/teacher/exams/[id]/regenerate.ts';
import { onRequestPost as examPublishPost } from '../functions/api/teacher/exams/[id]/publish.ts';
import { onRequestGet as studentAssignmentsGet } from '../functions/api/student/assignments/index.ts';
import { onRequestGet as studentAssignmentDetailGet } from '../functions/api/student/assignments/[id]/index.ts';
import { onRequestPost as studentHelpPost } from '../functions/api/student/assignments/[id]/help.ts';
import {
  onRequestPost as studentMsgPost,
  onRequestPatch as studentMsgPatch,
} from '../functions/api/student/assignments/[id]/message.ts';
import { onRequestPost as mistakesPost } from '../functions/api/mistakes/index.ts';

const TEACHER = { id: 10, username: 'teacher_wang', role: 'teacher' };
const STUDENT_A = { id: 1, username: 'xiaoming', role: 'student' };
const STUDENT_B = { id: 2, username: 'xiaohong', role: 'student' };

test('1. 角色隔离：学生访问教师接口返回 403，教师建班并支持学生凭邀请码加入', async () => {
  const { env, db } = createTestEnv({ withSeed: true });
  try {
    const forbidden = await callHandler(teacherAssignmentsGet, {
      env,
      request: makeRequest('/api/teacher/assignments'),
      user: STUDENT_A,
    });
    assert.equal(forbidden.status, 403);

    const created = await callHandler(classesPost, {
      env,
      request: makeRequest('/api/classes', {
        method: 'POST',
        body: { name: '高一(9)班', grade: '高一', subject: '数学' },
      }),
      user: TEACHER,
    });
    assert.equal(created.status, 201);
    const inviteCode = created.json.item.invite_code;
    assert.equal(inviteCode.length, 6);

    const joined = await callHandler(joinPost, {
      env,
      request: makeRequest('/api/classes/join', {
        method: 'POST',
        body: { invite_code: inviteCode },
      }),
      user: STUDENT_B,
    });
    assert.equal(joined.status, 200);
    assert.equal(joined.json.joined, true);

    const stuClasses = await callHandler(classesGet, {
      env,
      request: makeRequest('/api/classes'),
      user: STUDENT_B,
    });
    assert.equal(stuClasses.status, 200);
    assert.ok(stuClasses.json.items.some((c) => c.invite_code === inviteCode));
  } finally {
    db.close();
  }
});

test('2. 电子版多格式拆题：自动拆题、分离答案并匹配沪教版知识点', async () => {
  const { env, db } = createTestEnv({ withSeed: true });
  try {
    const sample = [
      '1. 解分式不等式 $\\dfrac{x - 5}{x + 3} \\le 0$。',
      '答案：$(-3, 5]$',
      '解析：等价于 $(x-5)(x+3) \\le 0$ 且 $x \\neq -3$。',
      '',
      '2. 求函数 $f(x) = \\sqrt{x - 1} + 2\\ (x \\ge 1)$ 的反函数。',
      '答案：$f^{-1}(x) = (x - 2)^2 + 1\\ (x \\ge 2)$',
      '解析：反解并写出定义域 $x \\ge 2$。',
    ].join('\n');

    const res = await callHandler(parsePost, {
      env,
      request: makeRequest('/api/teacher/assignments/parse', {
        method: 'POST',
        body: { text: sample, filename: '第2章测试.docx', source_format: 'docx' },
      }),
      user: TEACHER,
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.questions.length, 2);
    assert.equal(res.json.questions[0].kp_id, 14);
    assert.ok(!res.json.questions[0].stem.includes('(-3, 5]'), '题干中不得残留参考答案');
    assert.ok(res.json.questions[0].answer.includes('(-3, 5]'));
    assert.equal(res.json.questions[1].kp_id, 30);
  } finally {
    db.close();
  }
});

test('3. 完整闭环：发作业 -> 学生受控求助 -> 拍照自动撞库 -> AI转人工留言 -> 教师统计与回复', async () => {
  const { env, db } = createTestEnv({ withSeed: true });
  try {
    // 教师发布新作业（关闭直接看完整解析）
    const pub = await callHandler(teacherAssignmentsPost, {
      env,
      request: makeRequest('/api/teacher/assignments', {
        method: 'POST',
        body: {
          class_id: 101,
          title: '周四晚间随堂小练',
          ai_mode: 'guided',
          allow_full_solution: false,
          source_format: 'docx',
          questions: [
            {
              label: '第1题',
              stem: '解分式不等式 $\\dfrac{x - 6}{x + 4} \\le 0$。',
              answer: '$(-4, 6]$',
              solution: '等价于 $(x-6)(x+4) \\le 0$ 且 $x \\neq -4$。',
              hint: '先排除分母为 0 的点。',
              kp_id: 14,
              difficulty: 'basic',
            },
            {
              label: '第2题',
              stem: '已知 $x \\ge 5$，求函数 $f(x) = x + \\dfrac{16}{x}$ 的最小值。',
              answer: '$\\dfrac{41}{5}$',
              solution: '取等点 $x=4$ 不在区间内，改用对勾函数递增得 $f(5)=\\dfrac{41}{5}$。',
              hint: '先验均值不等式取等点是否在定义域内。',
              kp_id: 9,
              difficulty: 'medium',
            },
          ],
        },
      }),
      user: TEACHER,
    });
    assert.equal(pub.status, 201);
    const assignmentId = pub.json.item.id;

    // 学生查看作业列表与详情（未解锁时看不到答案）
    const stuList = await callHandler(studentAssignmentsGet, {
      env,
      request: makeRequest('/api/student/assignments'),
      user: STUDENT_A,
    });
    assert.equal(stuList.status, 200);
    assert.ok(stuList.json.items.some((a) => a.id === assignmentId));

    const stuDetail = await callHandler(studentAssignmentDetailGet, {
      env,
      request: makeRequest(`/api/student/assignments/${assignmentId}`),
      user: STUDENT_A,
      params: { id: String(assignmentId) },
    });
    assert.equal(stuDetail.status, 200);
    const q1 = stuDetail.json.questions[0];
    const q2 = stuDetail.json.questions[1];
    assert.equal(q1.answer, '');
    assert.equal(q1.unlocked_solution, false);

    // 老师关闭了直接看完整解析，学生尝试看完整解析应被 403 拦住
    const blockedSol = await callHandler(studentHelpPost, {
      env,
      request: makeRequest(`/api/student/assignments/${assignmentId}/help`, {
        method: 'POST',
        body: { question_id: q1.id, action: 'full_solution' },
      }),
      user: STUDENT_A,
      params: { id: String(assignmentId) },
    });
    assert.equal(blockedSol.status, 403);

    // 学生对第1题发起苏格拉底 AI 求助
    const chatRes = await callHandler(studentHelpPost, {
      env,
      request: makeRequest(`/api/student/assignments/${assignmentId}/help`, {
        method: 'POST',
        body: { question_id: q1.id, action: 'guided_chat', message: '我算出来 [-4, 6] 哪里错了？' },
      }),
      user: STUDENT_A,
      params: { id: String(assignmentId) },
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.json.messages.length, 2);

    const forged = await callHandler(studentMsgPost, {
      env, user: STUDENT_A, params: { id: String(assignmentId) },
      request: makeRequest('/api/test', { method: 'POST',
        body: { question_id: q2.id, help_log_id: chatRes.json.help_log_id } }),
    });
    assert.equal(forged.status, 400);

    // 学生仍不明白 -> 匿名留言给老师（自动带 AI 对话记录）
    const msgRes = await callHandler(studentMsgPost, {
      env,
      request: makeRequest(`/api/student/assignments/${assignmentId}/message`, {
        method: 'POST',
        body: {
          question_id: q1.id,
          help_log_id: chatRes.json.help_log_id,
          student_note: '老师我还是没太明白为什么 -4 必须空心',
          is_anonymous: true,
        },
      }),
      user: STUDENT_A,
      params: { id: String(assignmentId) },
    });
    assert.equal(msgRes.status, 201);
    const msgId = msgRes.json.item.id;

    // 学生通过错题本录入第2题原题 -> 自动撞库匹配到作业第2题（channel='auto_match'）
    const mistakeRes = await callHandler(mistakesPost, {
      env,
      request: makeRequest('/api/mistakes', {
        method: 'POST',
        body: {
          source: '拍照录题',
          stem: '已知 $x \\ge 5$，求函数 $f(x) = x + \\dfrac{16}{x}$ 的最小值。',
          kp_ids: [9],
        },
      }),
      user: STUDENT_A,
    });
    assert.equal(mistakeRes.status, 201);
    assert.equal(mistakeRes.json.assignment_match.matched, true);
    assert.equal(mistakeRes.json.assignment_match.question_id, q2.id);

    const locked = await callHandler(studentAssignmentDetailGet, {
      env, user: STUDENT_A, params: { id: String(assignmentId) }, request: makeRequest('/api/test'),
    });
    assert.equal(locked.json.questions[1].answer, '');
    assert.equal(locked.json.questions[1].solution, '');

    // 教师查看该作业学情统计，应看到第1题 direct 求助 + 第2题 auto_match 撞库
    const statsRes = await callHandler(assignmentStatsGet, {
      env,
      request: makeRequest(`/api/teacher/assignments/${assignmentId}`),
      user: TEACHER,
      params: { id: String(assignmentId) },
    });
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.json.summary.auto_match_logs, 1);
    assert.equal(statsRes.json.summary.open_messages, 1);

    // 教师生成 AI 共性诊断（本地离线兜底也能成功）
    const insRes = await callHandler(insightsPost, {
      env,
      request: makeRequest(`/api/teacher/assignments/${assignmentId}/insights`, {
        method: 'POST',
        body: {},
      }),
      user: TEACHER,
      params: { id: String(assignmentId) },
    });
    assert.equal(insRes.status, 200);
    assert.ok(insRes.json.insight.headline);

    // 教师留言箱看到匿名留言并附带 AI 对话记录，随后回复
    const inbox = await callHandler(teacherMsgsGet, {
      env,
      request: makeRequest(`/api/teacher/messages?assignment_id=${assignmentId}`),
      user: TEACHER,
    });
    assert.equal(inbox.status, 200);
    const targetMsg = inbox.json.items.find((m) => m.id === msgId);
    assert.ok(targetMsg);
    assert.equal(targetMsg.student_id, null);
    assert.equal(targetMsg.student_name, null);
    assert.equal(targetMsg.display_student, '匿名同学');
    assert.equal(targetMsg.ai_chat_history.length, 2);

    const replyRes = await callHandler(teacherMsgReplyPost, {
      env,
      request: makeRequest(`/api/teacher/messages/${msgId}/reply`, {
        method: 'POST',
        body: { reply: '因为 x=-4 时分母为 0 无意义，所以永远画空心！', status: 'replied' },
      }),
      user: TEACHER,
      params: { id: String(msgId) },
    });
    assert.equal(replyRes.status, 200);

    // 学生标记已读
    const readRes = await callHandler(studentMsgPatch, {
      env,
      request: makeRequest(`/api/student/assignments/${assignmentId}/message`, {
        method: 'PATCH',
        body: { message_id: msgId },
      }),
      user: STUDENT_A,
      params: { id: String(assignmentId) },
    });
    assert.equal(readRes.status, 200);
  } finally {
    db.close();
  }
});

test('4. 班级 30 知识点热力图 + 一键出卷 -> 换题 -> 编辑 -> 一键发布为补漏作业', async () => {
  const { env, db } = createTestEnv({ withSeed: true });
  try {
    const overview = await callHandler(classOverviewGet, {
      env,
      request: makeRequest('/api/classes/101/overview'),
      user: TEACHER,
      params: { id: '101' },
    });
    assert.equal(overview.status, 200);
    assert.ok(overview.json.student_count >= 7);
    assert.ok(overview.json.top_weak_kps.length > 0);

    const gen = await callHandler(examGenPost, {
      env,
      request: makeRequest('/api/teacher/exams/generate', {
        method: 'POST',
        body: {
          class_id: 101,
          source_assignment_id: 101,
          question_count: 4,
          difficulty: 'balanced',
          include_original: true,
        },
      }),
      user: TEACHER,
    });
    assert.equal(gen.status, 201);
    const examId = gen.json.id;
    assert.equal(gen.json.questions.length, 4);

    const regen = await callHandler(examRegenPost, {
      env,
      request: makeRequest(`/api/teacher/exams/${examId}/regenerate`, {
        method: 'POST',
        body: { seq_no: 2 },
      }),
      user: TEACHER,
      params: { id: String(examId) },
    });
    assert.equal(regen.status, 200);
    assert.equal(regen.json.questions.length, 4);

    const patched = await callHandler(examPatch, {
      env,
      request: makeRequest(`/api/teacher/exams/${examId}`, {
        method: 'PATCH',
        body: { title: '高一(3)班 · 补漏小测（已修订）' },
      }),
      user: TEACHER,
      params: { id: String(examId) },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.json.item.title, '高一(3)班 · 补漏小测（已修订）');

    const detail = await callHandler(examDetailGet, {
      env,
      request: makeRequest(`/api/teacher/exams/${examId}`),
      user: TEACHER,
      params: { id: String(examId) },
    });
    assert.equal(detail.status, 200);

    const published = await callHandler(examPublishPost, {
      env,
      request: makeRequest(`/api/teacher/exams/${examId}/publish`, {
        method: 'POST',
        body: { class_id: 101, ai_mode: 'guided' },
      }),
      user: TEACHER,
      params: { id: String(examId) },
    });
    assert.equal(published.status, 201);
    assert.ok(published.json.assignment_id > 0);
  } finally {
    db.close();
  }
});

test('教师不能跨账号出卷、查看学情、回复留言或发布试卷，未入班学生不能求助', async () => {
  const { env, db } = createTestEnv();
  try {
    db.sqlite.exec("INSERT INTO users (id, username, password_hash, role) VALUES (99,'other_teacher','unused','teacher')");
    const other = { id: 99, username: 'other_teacher', role: 'teacher' };
    for (const body of [{ class_id: 101 }, { source_assignment_id: 101 }]) {
      const res = await callHandler(examGenPost, { env, user: other,
        request: makeRequest('/api/teacher/exams/generate', { method: 'POST', body }) });
      assert.equal(res.status, 404);
    }
    for (const [handler, table, method] of [
      [assignmentStatsGet, 'assignments', 'GET'], [classOverviewGet, 'classes', 'GET'],
      [teacherMsgReplyPost, 'teacher_messages', 'POST'], [examPublishPost, 'generated_exams', 'POST'],
      [studentHelpPost, 'assignments', 'POST'], [studentAssignmentDetailGet, 'assignments', 'GET'],
    ]) {
      const { id } = db.sqlite.prepare('SELECT id FROM ' + table + ' LIMIT 1').get();
      const user = [studentHelpPost, studentAssignmentDetailGet].includes(handler) ? STUDENT_B : other;
      const res = await callHandler(handler, { env, user, params: { id: String(id) },
        request: makeRequest('/api/test', { method }) });
      assert.equal(res.status, 404);
    }
  } finally { db.close(); }
});

test('自动撞库保留数学条件，拒绝同模板不同数值、符号和歧义题', async () => {
  const { matchMistakeToAssignments } = await import('../server/teacher.ts');
  const { env, db } = createTestEnv();
  try {
    const stem = '已知函数 f(x)=x+16/x，求 x>5 时的最小值';
    db.sqlite.prepare('UPDATE assignment_questions SET stem=? WHERE assignment_id=101').run(stem);
    for (const input of [stem.replace('16', '18'), stem.replace('>', '<'), stem]) {
      assert.equal((await matchMistakeToAssignments(env, 1, input, 1)).matched, false);
    }
  } finally { db.close(); }
});

test('切题图只对已入班学生可见，关闭作业后失效', async () => {
  const { onRequestGet } = await import('../functions/api/student/assignments/[id]/image.ts');
  const { env, db } = createTestEnv();
  try {
    db.sqlite.exec(`
      INSERT INTO paper_imports (id,user_id,title,status,page_count) VALUES (90,10,'测验','awaiting_selection',1);
      INSERT INTO paper_pages (id,paper_id,user_id,page_no,r2_key,content_type) VALUES (91,90,10,1,'page','image/jpeg');
      INSERT INTO paper_candidates (paper_id,page_id,user_id,label,bbox,crop_r2_key,suspected_wrong)
        VALUES (90,91,10,'1','[]','crop',0);
      UPDATE assignments SET source_paper_id=90 WHERE id=101;
      UPDATE assignment_questions SET crop_r2_key='crop' WHERE id=1011;
    `);
    await env.FILES.put('crop', 'question-image');
    const read = user => callHandler(onRequestGet, { env, user, params: { id: '101' },
      request: makeRequest('/api/student/assignments/101/image?question_id=1011') });
    assert.equal((await read(STUDENT_A)).text, 'question-image');
    assert.equal((await read(STUDENT_B)).status, 404);
    db.sqlite.exec("UPDATE assignments SET status='closed' WHERE id=101");
    assert.equal((await read(STUDENT_A)).status, 404);
  } finally { db.close(); }
});

test('批量回复仅覆盖同题待回复留言，保留已有回复', async () => {
  const { env, db } = createTestEnv();
  try {
    db.sqlite.exec(`INSERT INTO teacher_messages (id,assignment_id,question_id,student_id,teacher_id,student_note)
      VALUES (801,101,1011,11,10,'A'), (802,101,1011,12,10,'B'), (803,101,1012,11,10,'C')`);
    const res = await callHandler(teacherMsgReplyPost, { env, user: TEACHER, params: { id: '801' },
      request: makeRequest('/api/test', { method: 'POST', body: { reply: '统一答复', batch_same_question: true } }) });
    assert.equal(res.status, 200);
    const replies = db.sqlite.prepare('SELECT id FROM teacher_messages WHERE teacher_reply=? ORDER BY id')
      .all('统一答复').map(r => r.id);
    assert.ok(replies.includes(801) && replies.includes(802));
    assert.ok(!replies.includes(803) && !replies.includes(703));
    assert.equal(res.json.affected, replies.length);
  } finally { db.close(); }
});
