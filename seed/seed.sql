-- 演示数据（仅本地测试）。明文测试密码见 seed/README.md。
INSERT OR IGNORE INTO users (id, username, password_hash) VALUES
  (1, 'xiaoming', 'pbkdf2$100000$uq3D1hD0Uv2XqfE69qUt8w==$YpVy2ZMn1lXRElrakl51T0xeIJXuOwtLCRgv0mOAaxo='),
  (2, 'xiaohong', 'pbkdf2$100000$VnKTJGWUsGbKuKGUehsNEw==$p84aNFJd00QZqC16+DqV3J8xLzpcRF9p2Gur3ptBy20=');

INSERT OR IGNORE INTO profiles (user_id, nickname, school, grade, class_name) VALUES
  (1, '小明', '示例中学', '高一', '3 班'),
  (2, '小红', '示例中学', '高一', '5 班');

INSERT OR IGNORE INTO learning_preferences (user_id, explain_style, daily_goal) VALUES
  (1, 'guided', 5),
  (2, 'foundation', 4);

-- 小明的演示错题（覆盖不同章节与错因，便于直接体验学习档案与个性化推荐）
INSERT OR IGNORE INTO mistakes (id, user_id, source, stem, my_answer, correct_answer, error_causes, error_note, correction, status, pipeline_state, created_at, updated_at) VALUES
  (
    901, 1, '高一上第一次月考 第4题',
    '已知关于 $x$ 的方程 $x^2 - 2ax + a + 2 = 0$ 的两个实根一个小于 $1$，一个大于 $1$，求实数 $a$ 的取值范围。',
    '$a > 1$（只算了 $\Delta > 0$）',
    '$a > 3$',
    '["方法不会","概念不清"]',
    '忘记直接用二次函数在分界点处的符号 $f(1) < 0$，硬算判别式卡住了',
    '令 $f(x)=x^2-2ax+a+2$，开口向上且两根分居 $1$ 两侧等价于 $f(1) < 0$，即 $1 - 2a + a + 2 < 0 \Rightarrow a > 3$。',
    'review', 'manual',
    datetime('now', '-3 days'), datetime('now', '-2 days')
  ),
  (
    902, 1, '高一上第一次月考 第7题',
    '已知集合 $A = \{x \mid m-1 \le x \le 2m+1\}$，$B = \{x \mid -2 \le x \le 5\}$，若 $A \subseteq B$，求实数 $m$ 的取值范围。',
    '$[-1, 2]$',
    '$(-\infty, -2) \cup [-1, 2]$',
    '["审题错误","概念不清"]',
    '忘了讨论 $A = \varnothing$ 的情况，而且端点 $m = -2$ 没有单独验算',
    '分两类：① $A = \varnothing$ 时 $m-1 > 2m+1 \Rightarrow m < -2$；② $A \neq \varnothing$ 时 $-2 \le m-1 \le 2m+1 \le 5 \Rightarrow -1 \le m \le 2$。合并得 $(-\infty, -2) \cup [-1, 2]$。',
    'todo', 'manual',
    datetime('now', '-2 days'), datetime('now', '-2 days')
  ),
  (
    903, 1, '高一上周练 第15题',
    '解分式不等式 $\dfrac{x - 3}{x + 1} \le 0$。',
    '$[-1, 3]$',
    '$(-1, 3]$',
    '["审题错误","粗心"]',
    '直接转化为 $(x-3)(x+1) \le 0$，忘记把分母为 $0$ 的 $x = -1$ 挖空',
    '等价于 $(x-3)(x+1) \le 0$ 且 $x + 1 \neq 0$，解集为 $(-1, 3]$。',
    'todo', 'manual',
    datetime('now', '-1 day'), datetime('now', '-1 day')
  ),
  (
    904, 1, '高一上周练 第17(3)题',
    '已知 $x \ge 4$，求函数 $f(x) = x + \dfrac{9}{x}$ 的最小值。',
    '$6$',
    '$\dfrac{25}{4}$',
    '["概念不清"]',
    '直接套用均值不等式 $2\sqrt{9}=6$，没检查取等点 $x=3$ 不在 $x \ge 4$ 内',
    '取等点 $x=3 \notin [4, +\infty)$，由对勾函数在 $[3,+\infty)$ 单调递增知 $f_{\min}=f(4)=\dfrac{25}{4}$。',
    'corrected', 'manual',
    datetime('now', '-18 hours'), datetime('now', '-10 hours')
  );

INSERT OR IGNORE INTO mistake_kps (mistake_id, kp_id) VALUES
  (901, 3),
  (902, 5),
  (903, 14),
  (904, 9);

-- 小明的演示变式作答与四态掌握度（带真实 24h+ 时间跨度，开箱可验隔日升级）
INSERT OR IGNORE INTO practice_attempts (id, user_id, variant_id, kp_id, selected_indices_json, step_results_json, key_steps_correct, final_correct, used_hints, is_independent_success, created_at) VALUES
  (901, 1, 101, 1, '[0,1]', '[true,true]', 1, 1, 0, 1, datetime('now', '-50 hours')),
  (902, 1, 102, 1, '[0,2]', '[true,true]', 1, 1, 0, 1, datetime('now', '-10 hours')),
  (903, 1, 103, 3, '[0,0,0]', '[true,true,true]', 1, 1, 0, 1, datetime('now', '-28 hours')),
  (904, 1, 108, 9, '[0,1]', '[true,true]', 1, 1, 0, 1, datetime('now', '-3 hours'));

INSERT OR IGNORE INTO kp_mastery (user_id, kp_id, state, consecutive_independent, first_independent_variant_id, first_independent_at, last_attempt_at, next_review_at, updated_at) VALUES
  (1, 1,  'mastered',      2, 101, datetime('now', '-50 hours'), datetime('now', '-10 hours'), NULL,                         datetime('now', '-10 hours')),
  (1, 3,  'consolidating', 1, 103, datetime('now', '-28 hours'), datetime('now', '-28 hours'), datetime('now', '-4 hours'),  datetime('now', '-28 hours')),
  (1, 5,  'learning',      0, NULL, NULL,                        NULL,                         datetime('now', '-1 hour'),   datetime('now', '-2 days')),
  (1, 9,  'consolidating', 1, 108, datetime('now', '-3 hours'),  datetime('now', '-3 hours'),  datetime('now', '+21 hours'), datetime('now', '-3 hours')),
  (1, 14, 'learning',      0, NULL, NULL,                        NULL,                         datetime('now', '-1 hour'),   datetime('now', '-1 day'));

INSERT OR IGNORE INTO kp_mastery_events (id, user_id, kp_id, from_state, to_state, reason, evidence_type, mistake_id, variant_id, attempt_id, meta, created_at) VALUES
  (901, 1, 1, 'unlearned', 'consolidating', '首次无提示独立完成变式题（关键步与终答全对）', 'practice', NULL, 101, 901, '{"used_hints":0,"key_steps_ok":true,"final_ok":true}', datetime('now', '-50 hours')),
  (902, 1, 1, 'consolidating', 'mastered', '间隔 40 小时，在新变式上再次无提示独立成功，达到「已掌握」', 'practice', NULL, 102, 902, '{"used_hints":0,"key_steps_ok":true,"final_ok":true,"hours_since_first":40}', datetime('now', '-10 hours')),
  (903, 1, 3, 'unlearned', 'learning', '录入关联错题「高一上第一次月考 第4题」', 'mistake', 901, NULL, NULL, '{}', datetime('now', '-3 days')),
  (904, 1, 3, 'learning', 'consolidating', '无提示独立完成深度变式题，24 小时后复测新变式即可升级已掌握', 'practice', NULL, 103, 903, '{"used_hints":0,"key_steps_ok":true,"final_ok":true}', datetime('now', '-28 hours')),
  (905, 1, 5, 'unlearned', 'learning', '录入关联错题「高一上第一次月考 第7题」', 'mistake', 902, NULL, NULL, '{}', datetime('now', '-2 days')),
  (906, 1, 9, 'unlearned', 'learning', '录入关联错题「高一上周练 第17(3)题」', 'mistake', 904, NULL, NULL, '{}', datetime('now', '-18 hours')),
  (907, 1, 9, 'learning', 'consolidating', '无提示独立完成变式题，待 24 小时后隔日复测巩固', 'practice', NULL, 108, 904, '{"used_hints":0,"key_steps_ok":true,"final_ok":true}', datetime('now', '-3 hours')),
  (908, 1, 14, 'unlearned', 'learning', '录入关联错题「高一上周练 第15题」', 'mistake', 903, NULL, NULL, '{}', datetime('now', '-1 day'));

-- 小明的 L2 结构化易错习惯卡片 & L3 综合画像演示数据
INSERT OR IGNORE INTO learner_memory_facts (id, user_id, kp_id, category, statement, evidence_json, seen_count, confidence, status, origin, created_at, updated_at) VALUES
  (901, 1, 5, 'misconception', '处理含参子集 A ⊆ B 时容易漏掉 A = ∅ 分支，且容易忘记单独回代验算边界临界点', '[{"type":"mistake","id":902,"label":"高一上第一次月考 第7题"}]', 2, 'recurring', 'active', 'ai', datetime('now', '-2 days'), datetime('now', '-1 day')),
  (902, 1, 14, 'habit', '解含等号的分式不等式转为整式乘积后，常忘记把分母为 0 的点挖空写成开区间', '[{"type":"mistake","id":903,"label":"高一上周练 第15题"}]', 2, 'recurring', 'active', 'ai', datetime('now', '-1 day'), datetime('now', '-1 day')),
  (903, 1, 9, 'misconception', '套用基本不等式求最值时容易跳过「三相等」验算，忽略取等点是否在题目给定区间内', '[{"type":"mistake","id":904,"label":"高一上周练 第17(3)题"}]', 1, 'observing', 'active', 'ai', datetime('now', '-12 hours'), datetime('now', '-12 hours')),
  (904, 1, 1, 'strength', '已稳定掌握换底公式连乘消去中间底数与反向求真数', '[{"type":"attempt","id":901,"label":"换底连乘化简"},{"type":"attempt","id":902,"label":"换底反求真数"}]', 2, 'recurring', 'active', 'ai', datetime('now', '-10 hours'), datetime('now', '-10 hours'));

INSERT OR IGNORE INTO learner_profile_synthesis (user_id, summary_text, focus_points_json, recent_wins_json, last_consolidated_at, pending_l1_count, updated_at) VALUES
  (
    1,
    '小明目前在沪教版必修第一册第1–2章的代数运算基础较稳，但核心失分集中在「边界与隐含前提核验」：含参集合子集易漏空集分支、分式不等式易漏分母不为 0、基本不等式偶有跳过取等点检验。建议优先在思路第一步建立“先写限制条件与分类分支”的习惯。',
    '["含参子集先判空集再验边界","分式不等式商转积不忘分母不为 0","基本不等式务必验证等号落在定义域内"]',
    '["3.2 对数换底连乘已通过隔日复测升级「已掌握」","2.2 二次方程根分布已满 24 小时，待隔日复测冲刺已掌握"]',
    datetime('now', '-6 hours'),
    0,
    datetime('now', '-6 hours')
  );


-- =====================================================================
-- migration:0011
-- 教师端与班级教学闭环演示数据（比赛开箱即用）
-- =====================================================================

-- 教师账号：teacher_wang / demo-tw-2026；模拟同班同学：stu_01 ~ stu_06 / demo-stu-2026
INSERT OR IGNORE INTO users (id, username, password_hash, role) VALUES
  (10, 'teacher_wang', 'pbkdf2$100000$2VaOiiyg0P6Fy9LuZkySuQ==$sEvR3I08vh/FsfMKiHs/7IYW52UBGNqx3STvmCC/cL8=', 'teacher'),
  (11, 'stu_zhangwei', 'pbkdf2$100000$ZxN7tJDuujhdlTcSWtkuyQ==$yLJTbjTuSydi1UIflRCPrcnBUDAdSW1qcE49jn8G2gA=', 'student'),
  (12, 'stu_linsiqi',  'pbkdf2$100000$ZxN7tJDuujhdlTcSWtkuyQ==$yLJTbjTuSydi1UIflRCPrcnBUDAdSW1qcE49jn8G2gA=', 'student'),
  (13, 'stu_chenhao',  'pbkdf2$100000$ZxN7tJDuujhdlTcSWtkuyQ==$yLJTbjTuSydi1UIflRCPrcnBUDAdSW1qcE49jn8G2gA=', 'student'),
  (14, 'stu_zhouyu',   'pbkdf2$100000$ZxN7tJDuujhdlTcSWtkuyQ==$yLJTbjTuSydi1UIflRCPrcnBUDAdSW1qcE49jn8G2gA=', 'student'),
  (15, 'stu_zhaozimo', 'pbkdf2$100000$ZxN7tJDuujhdlTcSWtkuyQ==$yLJTbjTuSydi1UIflRCPrcnBUDAdSW1qcE49jn8G2gA=', 'student'),
  (16, 'stu_sunjia',   'pbkdf2$100000$ZxN7tJDuujhdlTcSWtkuyQ==$yLJTbjTuSydi1UIflRCPrcnBUDAdSW1qcE49jn8G2gA=', 'student');

INSERT OR IGNORE INTO profiles (user_id, nickname, school, grade, class_name) VALUES
  (10, '王老师', '示例中学', '高一', '高一(3)班 数学'),
  (11, '张伟',   '示例中学', '高一', '3 班'),
  (12, '林思琪', '示例中学', '高一', '3 班'),
  (13, '陈浩然', '示例中学', '高一', '3 班'),
  (14, '周雨桐', '示例中学', '高一', '3 班'),
  (15, '赵子墨', '示例中学', '高一', '3 班'),
  (16, '孙嘉欣', '示例中学', '高一', '3 班');

-- 演示班级：高一(3)班（邀请码 SH2026），含小明 + 6 名同学
INSERT OR IGNORE INTO classes (id, teacher_id, name, grade, subject, invite_code, created_at) VALUES
  (101, 10, '高一(3)班', '高一', '数学（沪教版·必修第一册）', 'SH2026', datetime('now', '-14 days'));

INSERT OR IGNORE INTO class_members (class_id, student_id, joined_at) VALUES
  (101, 1,  datetime('now', '-14 days')),
  (101, 11, datetime('now', '-14 days')),
  (101, 12, datetime('now', '-13 days')),
  (101, 13, datetime('now', '-13 days')),
  (101, 14, datetime('now', '-12 days')),
  (101, 15, datetime('now', '-12 days')),
  (101, 16, datetime('now', '-12 days'));

-- 模拟同班同学的部分掌握度数据（用于班级 30 知识点热力图）
INSERT OR IGNORE INTO kp_mastery (user_id, kp_id, state, consecutive_independent, updated_at) VALUES
  (11, 14, 'learning', 0, datetime('now', '-1 day')),
  (11, 5,  'learning', 0, datetime('now', '-2 days')),
  (11, 9,  'consolidating', 1, datetime('now', '-1 day')),
  (11, 1,  'mastered', 2, datetime('now', '-3 days')),
  (12, 14, 'learning', 0, datetime('now', '-1 day')),
  (12, 9,  'learning', 0, datetime('now', '-1 day')),
  (12, 3,  'consolidating', 1, datetime('now', '-2 days')),
  (12, 30, 'learning', 0, datetime('now', '-6 hours')),
  (13, 14, 'learning', 0, datetime('now', '-1 day')),
  (13, 5,  'learning', 0, datetime('now', '-2 days')),
  (13, 29, 'learning', 0, datetime('now', '-8 hours')),
  (14, 5,  'consolidating', 1, datetime('now', '-1 day')),
  (14, 9,  'learning', 0, datetime('now', '-1 day')),
  (14, 30, 'learning', 0, datetime('now', '-5 hours')),
  (15, 14, 'consolidating', 1, datetime('now', '-1 day')),
  (15, 3,  'learning', 0, datetime('now', '-2 days')),
  (15, 20, 'learning', 0, datetime('now', '-10 hours')),
  (16, 1,  'mastered', 2, datetime('now', '-4 days')),
  (16, 9,  'mastered', 2, datetime('now', '-2 days')),
  (16, 14, 'consolidating', 1, datetime('now', '-1 day'));

-- 演示作业 101：不等式与集合巩固（Word 电子卷导入）
INSERT OR IGNORE INTO assignments (id, class_id, teacher_id, title, description, ai_mode, allow_full_solution, source_format, source_filename, status, due_at, created_at, updated_at) VALUES
  (
    101, 101, 10,
    '第2章《等式与不等式》周二晚间巩固作业',
    '请独立完成以下 5 题，卡壳时可点题旁「问 AI 思路」获取苏格拉底启发，严禁照抄答案；仍不明白可直接留言给王老师。',
    'guided', 1, 'docx', '高一数学_第2章不等式周二作业.docx', 'published',
    datetime('now', '+1 day'), datetime('now', '-20 hours'), datetime('now', '-2 hours')
  ),
  (
    102, 101, 10,
    '第4–5章《函数性质与反函数》周末小测',
    '重点巩固对数不等式定义域、复合函数同增异减以及沪教版 5.4 反函数定义域书写规范。',
    'guided', 1, 'pdf', '沪教版必修一_函数与反函数小测.pdf', 'published',
    datetime('now', '+3 days'), datetime('now', '-8 hours'), datetime('now', '-3 hours')
  );

-- 作业 101 题目（5 题）
INSERT OR IGNORE INTO assignment_questions (id, assignment_id, seq_no, label, stem, answer, solution, hint, kp_id, difficulty, intent_note) VALUES
  (
    1011, 101, 1, '第1题',
    '解分式不等式 $\dfrac{x - 4}{x + 2} \le 0$。',
    '$(-2, 4]$',
    '原不等式等价于 $(x-4)(x+2) \le 0$ 且 $x + 2 \neq 0$。解 $(x-4)(x+2) \le 0$ 得 $-2 \le x \le 4$，再排除分母零点 $x = -2$，故解集为 $(-2, 4]$。',
    '先写分母不为 $0$ 的定义域限制，再将商非正转化为整式乘积非正。',
    14, 'basic', '检测含等号分式不等式的分母零点排除'
  ),
  (
    1012, 101, 2, '第2题',
    '已知集合 $A = \{x \mid m - 1 \le x \le 2m + 1\}$，$B = \{x \mid -2 \le x \le 5\}$，若 $A \subseteq B$，求实数 $m$ 的取值范围。',
    '$(-\infty, -2) \cup [-1, 2]$',
    '分两类讨论：① 当 $A = \varnothing$ 时，$m - 1 > 2m + 1 \Rightarrow m < -2$；② 当 $A \neq \varnothing$ 时，需满足 $m - 1 \le 2m + 1$、$m - 1 \ge -2$ 且 $2m + 1 \le 5$，解得 $-1 \le m \le 2$。合并得 $(-\infty, -2) \cup [-1, 2]$。',
    '看到含参集合 $A \subseteq B$，先检查 $A$ 有没有可能是空集！',
    5, 'medium', '检测含参子集讨论空集与边界端点检验'
  ),
  (
    1013, 101, 3, '第3题',
    '已知 $x \ge 4$，求函数 $f(x) = x + \dfrac{9}{x}$ 的最小值。',
    '$\dfrac{25}{4}$',
    '若直接用基本不等式 $x + \dfrac{9}{x} \ge 6$，取等点 $x = 3 \notin [4, +\infty)$，等号取不到。由对勾函数 $f(x) = x + \dfrac{9}{x}$ 在 $[3, +\infty)$ 上单调递增，知在 $[4, +\infty)$ 上最小值在左端点取得：$f_{\min} = f(4) = 4 + \dfrac{9}{4} = \dfrac{25}{4}$。',
    '套用基本不等式前，先算一下等号成立时的 $x$ 在不在 $[4, +\infty)$ 里！',
    9, 'medium', '检测基本不等式「三相等」失效后切对勾函数单调性'
  ),
  (
    1014, 101, 4, '第4题',
    '已知关于 $x$ 的方程 $x^2 - 2ax + a + 2 = 0$ 的两个实根一个小于 $2$，一个大于 $2$，求实数 $a$ 的取值范围。',
    '$a > 2$',
    '设 $f(x) = x^2 - 2ax + a + 2$，抛物线开口向上。两根分居 $2$ 两侧等价于 $f(2) < 0$（自动保证 $\Delta > 0$），即 $4 - 4a + a + 2 = 6 - 3a < 0 \Rightarrow a > 2$。',
    '画出开口向上的抛物线，观察两根夹住 $x = 2$ 时，点 $(2, f(2))$ 在 $x$ 轴上方还是下方？',
    3, 'medium', '检测二次函数图像法处理根的分布'
  ),
  (
    1015, 101, 5, '第5题',
    '若不等式 $|x - 1| + |x + 3| \ge a$ 对一切实数 $x$ 恒成立，求实数 $a$ 的取值范围。',
    '$a \le 4$',
    '由数轴几何意义，$|x - 1| + |x + 3|$ 表示点 $x$ 到 $1$ 和 $-3$ 的距离之和，最小值为 $|1 - (-3)| = 4$（当 $-3 \le x \le 1$ 时取到）。要使不等式恒成立，只需 $a \le 4$。',
    '把 $|x - 1| + |x + 3|$ 想象成数轴上点 $x$ 到 $1$ 和 $-3$ 两点的距离之和。',
    8, 'basic', '检测绝对值和的几何意义与恒成立转化'
  );

-- 作业 102 题目（4 题）
INSERT OR IGNORE INTO assignment_questions (id, assignment_id, seq_no, label, stem, answer, solution, hint, kp_id, difficulty, intent_note) VALUES
  (
    1021, 102, 1, '第1题',
    '求函数 $f(x) = \dfrac{\sqrt{4 - x}}{\ln(x - 1)}$ 的定义域。',
    '$(1, 2) \cup (2, 4]$',
    '需同时满足：$4 - x \ge 0$（偶次根式）、$x - 1 > 0$（对数真数）且 $\ln(x - 1) \neq 0$（分母不为 0，即 $x \neq 2$）。取交集得 $(1, 2) \cup (2, 4]$。',
    '把偶次根号、对数真数、分母不为 0 三个限制逐一列出取交集。',
    19, 'basic', '检测复合限制定义域与分母对数不为 0'
  ),
  (
    1022, 102, 2, '第2题',
    '求函数 $y = \log_{\frac{1}{2}}(x^2 - 2x - 3)$ 的单调递增区间。',
    '$(-\infty, -1)$',
    '第一步先求定义域：$x^2 - 2x - 3 > 0 \Rightarrow x < -1$ 或 $x > 3$。外层底数 $\frac{1}{2} \in (0,1)$ 递减，由同增异减需内层 $u = x^2 - 2x - 3$ 递减，内层在 $(-\infty, 1]$ 递减，与定义域取交集得 $(-\infty, -1)$。',
    '复合函数单调性铁律：先求真数 > 0 的定义域，再用同增异减！',
    20, 'medium', '检测对数复合函数定义域优先原则'
  ),
  (
    1023, 102, 3, '第3题',
    '解对数不等式 $\log_{\frac{1}{2}}(2x - 1) > \log_{\frac{1}{2}}(x + 2)$。',
    '$\left(\dfrac{1}{2}, 3\right)$',
    '底数 $\frac{1}{2} \in (0,1)$ 递减，原不等式等价于 $0 < 2x - 1 < x + 2$，解得 $\dfrac{1}{2} < x < 3$。',
    '去对数符号前既要看底数单调性变不变号，又要列出真数大于 0！',
    29, 'medium', '检测对数不等式底数变号与真数大于 0'
  ),
  (
    1024, 102, 4, '第4题',
    '求函数 $f(x) = \sqrt{x - 1} + 2\ (x \ge 1)$ 的反函数 $f^{-1}(x)$。',
    '$f^{-1}(x) = (x - 2)^2 + 1\ (x \ge 2)$',
    '原函数在 $[1, +\infty)$ 上严格递增，值域为 $[2, +\infty)$。由 $y - 2 = \sqrt{x - 1}$ 平方得 $x = (y - 2)^2 + 1$，互换 $x, y$ 并写明反函数定义域，得 $f^{-1}(x) = (x - 2)^2 + 1\ (x \ge 2)$。',
    '沪教版 5.4 反函数三步：反解 $x$、互换 $x,y$，最后一定别忘写反函数定义域（原函数值域）！',
    30, 'hard', '检测沪教版 5.4 反函数求法与定义域规范'
  );

-- 作业 101 学生查题/求助记录（覆盖多种深度与渠道，形成清晰的热力榜）
INSERT OR IGNORE INTO assignment_help_logs (id, assignment_id, question_id, student_id, action_type, channel, turn_count, summary, mistake_id, created_at, updated_at) VALUES
  -- 第1题（分式不等式，5/7 人求助：最热）
  (501, 101, 1011, 1,  'mistake_saved', 'direct',     2, '转化为乘积后把 x=-2 写成了闭区间，经引导意识到分母不能为 0', 903, datetime('now', '-16 hours'), datetime('now', '-15 hours')),
  (502, 101, 1011, 11, 'full_solution', 'direct',     3, '直接两边同乘 x+2 导致符号方向错误，最终查看了完整解析', NULL, datetime('now', '-15 hours'), datetime('now', '-14 hours')),
  (503, 101, 1011, 12, 'guided_chat',   'direct',     2, '不确定分子为 0 能不能取等号，问了端点开闭判定', NULL, datetime('now', '-14 hours'), datetime('now', '-14 hours')),
  (504, 101, 1011, 13, 'full_solution', 'auto_match', 1, '拍照录题自动匹配到作业第1题：漏排分母零点 x=-2', NULL, datetime('now', '-12 hours'), datetime('now', '-12 hours')),
  (505, 101, 1011, 15, 'hint',          'direct',     1, '查看了第一步提示后独立写出解集', NULL, datetime('now', '-10 hours'), datetime('now', '-10 hours')),
  -- 第2题（含参子集空集，4/7 人求助）
  (506, 101, 1012, 1,  'guided_chat',   'direct',     2, '漏掉 A=∅ 分支，且 m=-2 临界点不知道为什么不能取等', 902, datetime('now', '-15 hours'), datetime('now', '-15 hours')),
  (507, 101, 1012, 11, 'full_solution', 'direct',     3, '不会处理含参空集，查看完整解析后仍有困惑并给老师留言', NULL, datetime('now', '-13 hours'), datetime('now', '-13 hours')),
  (508, 101, 1012, 13, 'guided_chat',   'direct',     2, '把两类分支结果取了交集而不是并集', NULL, datetime('now', '-11 hours'), datetime('now', '-11 hours')),
  (509, 101, 1012, 14, 'hint',          'direct',     1, '看了空集提醒后补全了答案', NULL, datetime('now', '-9 hours'), datetime('now', '-9 hours')),
  -- 第3题（基本不等式取等失败，4/7 人求助）
  (510, 101, 1013, 1,  'full_solution', 'direct',     2, '直接套 2√9=6 忘了检验 x=3 不在 [4,+∞) 内', 904, datetime('now', '-14 hours'), datetime('now', '-14 hours')),
  (511, 101, 1013, 12, 'guided_chat',   'direct',     3, '知道取等点不在定义域内，但不清楚高一没学导数怎么证明对勾函数递增', NULL, datetime('now', '-12 hours'), datetime('now', '-11 hours')),
  (512, 101, 1013, 14, 'full_solution', 'direct',     2, '套用均值不等式得到 6，看解析后明白需改用对勾函数单调性', NULL, datetime('now', '-10 hours'), datetime('now', '-10 hours')),
  (513, 101, 1013, 15, 'guided_chat',   'auto_match', 1, '拍照提问自动归因到作业第3题：不清楚对勾函数拐点位置', NULL, datetime('now', '-8 hours'), datetime('now', '-8 hours')),
  -- 第4题（两根分居两侧，2/7 人求助）
  (514, 101, 1014, 12, 'hint',          'direct',     1, '忘了要不要额外列判别式 Δ>0', NULL, datetime('now', '-11 hours'), datetime('now', '-11 hours')),
  (515, 101, 1014, 15, 'guided_chat',   'direct',     2, '不确定开口向上时是 f(2)<0 还是 f(2)≤0', NULL, datetime('now', '-9 hours'), datetime('now', '-9 hours')),
  -- 第5题（绝对值不等式，1/7 人求助）
  (516, 101, 1015, 13, 'hint',          'direct',     1, '通过数轴几何意义提示很快算出最小值 4', NULL, datetime('now', '-9 hours'), datetime('now', '-9 hours')),
  -- 作业 102 部分求助记录
  (517, 102, 1024, 12, 'guided_chat',   'direct',     2, '求出了 (x-2)^2+1 但不知道反函数定义域为什么是 x≥2', NULL, datetime('now', '-5 hours'), datetime('now', '-5 hours')),
  (518, 102, 1024, 14, 'full_solution', 'direct',     2, '忘记写反函数定义域，看了完整解析', NULL, datetime('now', '-4 hours'), datetime('now', '-4 hours')),
  (519, 102, 1023, 13, 'guided_chat',   'direct',     2, '去对数时忘了把大于号反向，也漏了 2x-1>0', NULL, datetime('now', '-4 hours'), datetime('now', '-4 hours'));

-- 对话上下文示例（供教师留言箱展示“学生和 AI 聊到哪一步没懂”）
INSERT OR IGNORE INTO assignment_help_messages (id, help_log_id, role, content, created_at) VALUES
  (601, 507, 'user', '老师这题我算出来是 -1 ≤ m ≤ 2，为什么答案多了一段 m < -2？', datetime('now', '-13 hours')),
  (602, 507, 'assistant', '非常好的问题！根据沪教版《必修第一册》1.1 节，空集 $\varnothing$ 是任何集合的子集。当左端点 $m-1$ 严格大于右端点 $2m+1$ 时，集合 $A$ 里没有任何元素，即 $A=\varnothing$，此时 $A \subseteq B$ 自动成立。你可以试着解一下 $m-1 > 2m+1$ 看看得到什么？', datetime('now', '-13 hours')),
  (603, 507, 'user', '解出来是 m < -2，那为什么 m = -2 不能取等号呢？m = -2 的时候左右端点相等不是空的吗？', datetime('now', '-13 hours')),
  (604, 507, 'assistant', '这里要特别看清集合 $A$ 是**闭区间** $m-1 \le x \le 2m+1$。把 $m=-2$ 代进去变成 $-3 \le x \le -3$，它不是空集，而是单元素集合 $\{-3\}$，而 $-3$ 不在 $B=[-2,5]$ 里，所以 $m=-2$ 不满足条件！', datetime('now', '-13 hours')),
  (605, 511, 'user', '我知道均值不等式取等点 x=3 不在 x≥4 里，但我们高一还没学导数，怎么说明 x + 9/x 在 [4, +∞) 上递增？', datetime('now', '-12 hours')),
  (606, 511, 'assistant', '按沪教版《必修第一册》5.2 节定义法来证明：任取 $4 \le x_1 < x_2$，作差得 $f(x_1) - f(x_2) = (x_1 - x_2)\left(1 - \dfrac{9}{x_1 x_2}\right)$。因为 $x_1 x_2 > 16 > 9$，所以括号里大于 $0$，乘以负的 $(x_1 - x_2)$ 整体小于 $0$，从而 $f(x_1) < f(x_2)$，单调递增！', datetime('now', '-12 hours')),
  (607, 501, 'user', '我把分式转成 (x-4)(x+2) ≤ 0 算出来 [-2, 4]，哪里错了？', datetime('now', '-16 hours')),
  (608, 501, 'assistant', '转化思路很对，但漏了沪教版 2.2 节的铁律：分式不等式含等号时，分母零点永远不能取！代入 $x = -2$ 会让分母 $x+2=0$ 无意义，所以 $-2$ 必须是空心开区间，解集是 $(-2, 4]$。', datetime('now', '-16 hours'));

-- 预缓存作业 101 的 AI 共性卡点诊断（开箱即用，也可一键重新生成）
INSERT OR IGNORE INTO assignment_ai_insights (id, assignment_id, question_id, summary_json, updated_at) VALUES
  (
    101, 101, NULL,
    '{"headline":"全班核心卡点集中在「隐含边界条件遗漏」（分母不为 0、空集分支、均值不等式取等可达性）","teaching_focus":["课堂前 10 分钟优先精讲第 1、2、3 题（三题合计占全班 81% 的求助量）","第 1 题（5/7 人求助）：60% 同学转化为整式乘积后漏排除分母零点 x=-2，另有同学直接去分母乘以未知正负的 x+2","第 2 题（4/7 人求助）：普遍遗漏 A=∅ 分支，且闭区间临界点 m=-2 易误判为空集","第 3 题（4/7 人求助）：习惯性套用 2√ab=6 而跳过「三相等」验算，对高一定义法证对勾函数单调性尚不熟练"],"suggested_actions":["用 5 分钟对比展示闭区间与开区间空集判据（回扣沪教版 1.1 节）","针对第 1、2、3 题薄弱知识点一键生成 5 题随堂补漏小测"]}',
    datetime('now', '-2 hours')
  ),
  (
    102, 101, 1011,
    '{"headline":"第1题（分式不等式）：5 名同学求助，核心失分在分母排除点与非法去分母","clusters":[{"pattern":"商转积后未挖空分母零点 x=-2，误写闭区间 [-2, 4]","ratio":"60%","count":3},{"pattern":"未知 x+2 正负直接两边同乘去分母","ratio":"20%","count":1},{"pattern":"混淆分子零点与分母零点的开闭规则","ratio":"20%","count":1}],"textbook_tip":"回扣沪教版《必修第一册》2.2 节：含等号分式不等式必须同步保留分母不为 0，分母零点在数轴上永远空心。"}',
    datetime('now', '-2 hours')
  );

-- AI 没问明白 -> 教师后台留言箱演示数据（2 条未读 + 1 条已回复）
INSERT OR IGNORE INTO teacher_messages (id, assignment_id, question_id, student_id, teacher_id, help_log_id, student_note, is_anonymous, status, teacher_reply, replied_at, student_read_at, created_at, updated_at) VALUES
  (
    701, 101, 1012, 11, 10, 507,
    '王老师，AI 跟我解释了闭区间 m=-2 不是空集，但我还是容易搞混：什么时候含参空集写 >，什么时候写 ≥？明天上课能再对比讲一下开区间和闭区间吗？',
    0, 'open', '', NULL, NULL,
    datetime('now', '-12 hours'), datetime('now', '-12 hours')
  ),
  (
    702, 101, 1013, 12, 10, 511,
    '老师，对勾函数用定义法作差通分那一步我总算错符号，考试时大题可以直接画草图说单调性还是必须写完整作差证明？',
    1, 'open', '', NULL, NULL,
    datetime('now', '-11 hours'), datetime('now', '-11 hours')
  ),
  (
    703, 101, 1011, 1, 10, 501,
    '王老师，如果分式不等式右边不是 0（比如 ≤ 1），是不是先移项通分再转化，不能直接乘分母？',
    0, 'replied',
    '完全正确！右边不是 0 时严禁直接乘分母，一定要先移项把右边化为 0、通分成单一分式 $\dfrac{f(x)}{g(x)} \le 0$，再转化为 $f(x)g(x) \le 0$ 且 $g(x) \neq 0$。很棒的追问！',
    datetime('now', '-8 hours'), NULL,
    datetime('now', '-14 hours'), datetime('now', '-8 hours')
  );

-- 预置 1 份已生成的补漏小测卷（开箱即可预览、切换学生/教师卷、A4 打印）
INSERT OR IGNORE INTO generated_exams (id, teacher_id, class_id, source_assignment_id, title, subtitle, config_json, questions_json, created_at, updated_at) VALUES
  (
    101, 10, 101, 101,
    '高一(3)班 · 第2章不等式高频卡点 15 分钟补漏小测',
    '基于《第2章 等式与不等式 周二晚间巩固作业》薄弱点自动命制 · 严格遵循沪教版《必修第一册》教学范围',
    '{"question_count":4,"difficulty":"balanced","include_original":false,"focus_kp_ids":[14,5,9,3]}',
    '[
      {"seq_no":1,"kp_id":14,"kp_label":"2.2 分式不等式","difficulty":"basic","intent_note":"针对周二作业第1题（71% 求助率）：巩固移项通分与分母零点排除","stem":"解分式不等式 $\\dfrac{x + 1}{x - 3} \\ge 2$。","answer":"$(3, 7]$","solution":"先移项通分：$\\dfrac{x+1-2(x-3)}{x-3} \\ge 0 \\iff \\dfrac{7-x}{x-3} \\ge 0 \\iff (x-7)(x-3) \\le 0$ 且 $x \\neq 3$，解得 $3 < x \\le 7$。"},
      {"seq_no":2,"kp_id":5,"kp_label":"1.1 含参集合子集","difficulty":"medium","intent_note":"针对周二作业第2题（57% 求助率）：强化开区间空集判据（含等号）","stem":"已知开区间 $A = (a+1, 2a-3)$，$B = [1, 7]$，若 $A \\subseteq B$，求实数 $a$ 的取值范围。","answer":"$(-\\infty, 5]$","solution":"① $A=\\varnothing$ 时因 $A$ 为开区间，只需 $a+1 \\ge 2a-3 \\Rightarrow a \\le 4$；② $A\\neq\\varnothing$ 时 $a>4$ 且 $a+1\\ge 1, 2a-3\\le 7 \\Rightarrow 4 < a \\le 5$。合并得 $(-\\infty, 5]$。"},
      {"seq_no":3,"kp_id":9,"kp_label":"2.3 基本不等式与单调性","difficulty":"medium","intent_note":"针对周二作业第3题（57% 求助率）：检验取等点失效后改用对勾函数单调性（禁用导数）","stem":"已知 $x \\ge 3$，求函数 $g(x) = x + \\dfrac{4}{x} - 1$ 的最小值。","answer":"$\\dfrac{10}{3}$","solution":"基本不等式取等点 $x = 2 \\notin [3, +\\infty)$，等号取不到；由对勾函数 $x + \\dfrac{4}{x}$ 在 $[2, +\\infty)$ 上严格递增，故最小值为 $g(3) = 3 + \\dfrac{4}{3} - 1 = \\dfrac{10}{3}$。"},
      {"seq_no":4,"kp_id":3,"kp_label":"2.2 二次方程根的分布","difficulty":"hard","intent_note":"针对周二作业第4题变式：考察开口向下时判据符号反转","stem":"已知关于 $x$ 的方程 $-x^2 + (m+1)x - m + 2 = 0$ 的两实根分别在 $1$ 的两侧，求实数 $m$ 的取值范围。","answer":"$m \\in \\mathbb{R}$","solution":"设 $h(x) = -x^2 + (m+1)x - m + 2$，开口向下，两根分居 $1$ 两侧等价于 $h(1) > 0$。代入得 $h(1) = -1 + m + 1 - m + 2 = 2 > 0$ 恒成立，故 $m \\in \\mathbb{R}$。"}
    ]',
    datetime('now', '-1 hour'), datetime('now', '-1 hour')
  );
