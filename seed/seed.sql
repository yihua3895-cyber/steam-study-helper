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
    '$a > 1$（只算了 $\\Delta > 0$）',
    '$a > 3$',
    '["方法不会","概念不清"]',
    '忘记直接用二次函数在分界点处的符号 $f(1) < 0$，硬算判别式卡住了',
    '令 $f(x)=x^2-2ax+a+2$，开口向上且两根分居 $1$ 两侧等价于 $f(1) < 0$，即 $1 - 2a + a + 2 < 0 \\Rightarrow a > 3$。',
    'review', 'manual',
    datetime('now', '-3 days'), datetime('now', '-2 days')
  ),
  (
    902, 1, '高一上第一次月考 第7题',
    '已知集合 $A = \\{x \\mid m-1 \\le x \\le 2m+1\\}$，$B = \\{x \\mid -2 \\le x \\le 5\\}$，若 $A \\subseteq B$，求实数 $m$ 的取值范围。',
    '$[-1, 2]$',
    '$(-\\infty, -2) \\cup [-1, 2]$',
    '["审题错误","概念不清"]',
    '忘了讨论 $A = \\varnothing$ 的情况，而且端点 $m = -2$ 没有单独验算',
    '分两类：① $A = \\varnothing$ 时 $m-1 > 2m+1 \\Rightarrow m < -2$；② $A \\neq \\varnothing$ 时 $-2 \\le m-1 \\le 2m+1 \\le 5 \\Rightarrow -1 \\le m \\le 2$。合并得 $(-\\infty, -2) \\cup [-1, 2]$。',
    'todo', 'manual',
    datetime('now', '-2 days'), datetime('now', '-2 days')
  ),
  (
    903, 1, '高一上周练 第15题',
    '解分式不等式 $\\dfrac{x - 3}{x + 1} \\le 0$。',
    '$[-1, 3]$',
    '$(-1, 3]$',
    '["审题错误","粗心"]',
    '直接转化为 $(x-3)(x+1) \\le 0$，忘记把分母为 $0$ 的 $x = -1$ 挖空',
    '等价于 $(x-3)(x+1) \\le 0$ 且 $x + 1 \\neq 0$，解集为 $(-1, 3]$。',
    'todo', 'manual',
    datetime('now', '-1 day'), datetime('now', '-1 day')
  ),
  (
    904, 1, '高一上周练 第17(3)题',
    '已知 $x \\ge 4$，求函数 $f(x) = x + \\dfrac{9}{x}$ 的最小值。',
    '$6$',
    '$\\dfrac{25}{4}$',
    '["概念不清"]',
    '直接套用均值不等式 $2\\sqrt{9}=6$，没检查取等点 $x=3$ 不在 $x \\ge 4$ 内',
    '取等点 $x=3 \\notin [4, +\\infty)$，由对勾函数在 $[3,+\\infty)$ 单调递增知 $f_{\\min}=f(4)=\\dfrac{25}{4}$。',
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
