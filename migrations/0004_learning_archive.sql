-- 0004: 个人学习档案、知识点四态掌握度、证据链、2/3 步变式练习与学习偏好

CREATE TABLE learning_preferences (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  explain_style TEXT NOT NULL DEFAULT 'guided'
    CHECK (explain_style IN ('foundation', 'guided', 'concise')),
  daily_goal INTEGER NOT NULL DEFAULT 5
    CHECK (daily_goal >= 1 AND daily_goal <= 30),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE kp_mastery (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kp_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'unlearned'
    CHECK (state IN ('unlearned', 'learning', 'consolidating', 'mastered')),
  consecutive_independent INTEGER NOT NULL DEFAULT 0,
  first_independent_variant_id INTEGER,
  first_independent_at TEXT,
  last_attempt_at TEXT,
  next_review_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, kp_id)
);
CREATE INDEX idx_kp_mastery_user_state ON kp_mastery(user_id, state);

CREATE TABLE practice_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kp_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  source_mistake_id INTEGER REFERENCES mistakes(id) ON DELETE SET NULL,
  variant_kind TEXT NOT NULL DEFAULT 'immediate'
    CHECK (variant_kind IN ('immediate', 'followup')),
  tier TEXT NOT NULL DEFAULT 'basic'
    CHECK (tier IN ('basic', 'deep')),
  title TEXT NOT NULL DEFAULT '',
  stem TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  hints_json TEXT NOT NULL DEFAULT '[]',
  explain_json TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'preset'
    CHECK (origin IN ('preset', 'ai')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_practice_variants_kp ON practice_variants(kp_id, user_id);

CREATE TABLE practice_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id INTEGER NOT NULL REFERENCES practice_variants(id) ON DELETE CASCADE,
  kp_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  selected_indices_json TEXT NOT NULL,
  step_results_json TEXT NOT NULL,
  key_steps_correct INTEGER NOT NULL DEFAULT 0,
  final_correct INTEGER NOT NULL DEFAULT 0,
  used_hints INTEGER NOT NULL DEFAULT 0,
  is_independent_success INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_practice_attempts_user_kp ON practice_attempts(user_id, kp_id, created_at);

CREATE TABLE kp_mastery_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kp_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  from_state TEXT NOT NULL,
  to_state TEXT NOT NULL,
  reason TEXT NOT NULL,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('mistake', 'practice', 'manual')),
  mistake_id INTEGER REFERENCES mistakes(id) ON DELETE SET NULL,
  variant_id INTEGER REFERENCES practice_variants(id) ON DELETE SET NULL,
  attempt_id INTEGER REFERENCES practice_attempts(id) ON DELETE SET NULL,
  meta TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_kp_mastery_events_user_kp ON kp_mastery_events(user_id, kp_id, created_at);

ALTER TABLE ai_jobs ADD COLUMN kp_id INTEGER REFERENCES knowledge_points(id) ON DELETE CASCADE;
ALTER TABLE ai_jobs ADD COLUMN variant_id INTEGER REFERENCES practice_variants(id) ON DELETE CASCADE;

-- 扩充高一上数学知识树（保留 1~10 既有核心小目标，补全至 28 个可检验小目标）
INSERT OR IGNORE INTO knowledge_points (id, chapter, name) VALUES
  (1,  '对数运算',       '用换底公式消去连乘中的中间底数'),
  (2,  '幂函数',         '从图像对称性和正半轴单调性筛选整数指数'),
  (3,  '一元二次不等式', '把"两根分居 1 的两侧"转成二次函数在 1 处的符号条件'),
  (4,  '韦达定理',       '用韦达定理处理倒数和，并按"两不等实根"验参'),
  (5,  '集合',           '求含参区间的子集条件时，分别处理空集与非空集'),
  (6,  '集合',           '把三类计数翻译成三集合容斥等式'),
  (7,  '常用逻辑用语',   '分别检验两个方向的推出关系，用边界反例判断充分性、必要性'),
  (8,  '绝对值不等式',   '从绝对值和的最小值出发，写出含参不等式的解集'),
  (9,  '基本不等式',     '正变量、定积约束下求最小值，并验证等号能取到'),
  (10, '证明与反例',     '用一组满足全部前提的反例否定全称命题'),
  (11, '集合',           '区分元素与集合关系（∈ 与 ⊆）及含参集合互异性验参'),
  (12, '集合',           '借助数轴求集合交并补，准确核对端点开闭'),
  (13, '常用逻辑用语',   '写出全称/存在量词命题的否定并判断真假'),
  (14, '一元二次不等式', '解分式不等式时同步保留分母不为 0 的排除点'),
  (15, '一元二次不等式', '处理含参一元二次不等式时按二次项系数与判别式分类讨论'),
  (16, '一元二次不等式', '将区间恒成立问题转化为最值或端点函数值条件'),
  (17, '基本不等式',     '通过配凑定和/定积或"1 的代换"求条件最值'),
  (18, '基本不等式',     '当均值不等式等号取不到时，改用对勾函数单调性求最值'),
  (19, '函数概念与性质', '求复合函数或含分式、偶次根式、对数的定义域'),
  (20, '函数概念与性质', '用定义法或复合单调性（同增异减）判断函数单调区间'),
  (21, '函数概念与性质', '结合定义域对称性与奇偶性求参数或分段解析式'),
  (22, '函数概念与性质', '利用奇偶性与单调性解抽象函数不等式'),
  (23, '指数与对数运算', '熟练运用分数指数幂与对数运算法则化简求值'),
  (24, '指数与对数运算', '比较指、对、幂数值大小时合理选取中间值（0、1 等）'),
  (25, '函数与方程',     '用零点存在定理定位区间并结合单调性判断零点个数'),
  (26, '函数与方程',     '将方程根的个数转化为函数图像交点与参数范围'),
  (27, '幂函数',         '结合幂函数定义（系数为 1）与第一象限单调性求解析式'),
  (28, '证明与反例',     '用等价变形或作差比较法证明不等式并指明取等条件');

-- 预置高质量变式题库（含 2 步基础题与 3 步深度题；深度题自带互动视频讲解脚本）
INSERT OR IGNORE INTO practice_variants (id, kp_id, user_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, origin) VALUES
  (
    101, 1, NULL, 'immediate', 'basic',
    '换底公式连乘化简（基础 2 步）',
    '计算 $\log_2 3 \cdot \log_3 5 \cdot \log_5 8$ 的值。',
    '[
      {
        "role": "key_step",
        "label": "第一步：选择关键转化方式",
        "prompt": "要消去连乘中不同的底数 $2, 3, 5$，最直接的等价变形是哪一项？",
        "options": [
          "统一用换底公式化为 $\\dfrac{\\lg 3}{\\lg 2} \\cdot \\dfrac{\\lg 5}{\\lg 3} \\cdot \\dfrac{\\lg 8}{\\lg 5}$",
          "把真数直接相乘写成 $\\log_{2+3+5}(3\\cdot 5\\cdot 8)$",
          "拆成 $\\log_2 3 + \\log_3 5 + \\log_5 8$",
          "把底数提取公因数写成 $3\\log_2 8$"
        ],
        "correct_index": 0,
        "explanation": "换底公式 $\\log_a b = \\dfrac{\\lg b}{\\lg a}$ 可以让相邻项的分子分母约去。"
      },
      {
        "role": "final_answer",
        "label": "第二步：算出最终结果",
        "prompt": "约去中间项后化简 $\\dfrac{\\lg 8}{\\lg 2} = \\log_2 8$，结果为：",
        "options": ["$2$", "$3$", "$4$", "$8$"],
        "correct_index": 1,
        "explanation": "因为 $8 = 2^3$，所以 $\\log_2 8 = 3$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "观察三项的底数与真数：前一项的真数正好是后一项的底数。哪种公式能把它们变成分数相乘？"},
      {"level": 2, "title": "下一步", "content": "用换底公式 $\\log_a b = \\dfrac{\\lg b}{\\lg a}$ 把三个对数都写成常用对数的商。"},
      {"level": 3, "title": "局部推导", "content": "$\\dfrac{\\lg 3}{\\lg 2} \\cdot \\dfrac{\\lg 5}{\\lg 3} \\cdot \\dfrac{\\lg 8}{\\lg 5} = \\dfrac{\\lg 8}{\\lg 2} = \\log_2 8$，接下来把 $8$ 写成 $2$ 的幂即可。"}
    ]',
    '',
    'preset'
  ),
  (
    102, 1, NULL, 'followup', 'basic',
    '换底连乘反求真数（隔日变式 · 2 步）',
    '已知正数 $m$ 满足 $\log_3 4 \cdot \log_4 7 \cdot \log_7 m = 2$，求 $m$ 的值。',
    '[
      {
        "role": "key_step",
        "label": "第一步：化简左端连乘式",
        "prompt": "用换底公式约去中间底数 $4$ 和 $7$ 后，原方程等价于：",
        "options": [
          "$\\log_3 m = 2$",
          "$\\log_m 3 = 2$",
          "$\\log_7 m = 2$",
          "$\\log_4 m = 2$"
        ],
        "correct_index": 0,
        "explanation": "连乘约分后只保留首项底数 $3$ 和末项真数 $m$，即 $\\log_3 m = 2$。"
      },
      {
        "role": "final_answer",
        "label": "第二步：反求正数 $m$",
        "prompt": "由上一步的方程解得 $m =$：",
        "options": ["$6$", "$8$", "$9$", "$\\sqrt{3}$"],
        "correct_index": 2,
        "explanation": "$\\log_3 m = 2 \\Rightarrow m = 3^2 = 9$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "先不要急着解 $m$，先把左边三个对数的连乘用换底公式化简成一个对数。"},
      {"level": 2, "title": "下一步", "content": "$\\dfrac{\\lg 4}{\\lg 3}\\cdot\\dfrac{\\lg 7}{\\lg 4}\\cdot\\dfrac{\\lg m}{\\lg 7}$ 约分后等于 $\\log_3 m$。"},
      {"level": 3, "title": "局部推导", "content": "得到 $\\log_3 m = 2$ 后，利用指对互化 $m = 3^2$。"}
    ]',
    '',
    'preset'
  ),
  (
    103, 3, NULL, 'immediate', 'deep',
    '二次方程两根分居 $2$ 两侧（深度 3 步 · 含视频讲解）',
    '已知关于 $x$ 的方程 $x^2 - 2ax + a + 2 = 0$ 有两个实根，且一个根小于 $2$、另一个根大于 $2$，求实数 $a$ 的取值范围。',
    '[
      {
        "role": "strategy",
        "label": "第一步：思路转化（数形结合）",
        "prompt": "令 $f(x) = x^2 - 2ax + a + 2$，抛物线开口向上。要使两个零点分别在 $2$ 的两侧，核心几何条件是什么？",
        "options": [
          "只需 $f(2) < 0$",
          "只需判别式 $\\Delta > 0$",
          "只需对称轴 $x = a > 2$",
          "需要 $f(2) > 0$ 且 $a = 2$"
        ],
        "correct_index": 0,
        "explanation": "开口向上的抛物线只要在 $x=2$ 处位于 $x$ 轴下方，图像必然在 $2$ 的左右两侧各交 $x$ 轴一次。"
      },
      {
        "role": "key_step",
        "label": "第二步：关键核验（判别式是否需要额外列？）",
        "prompt": "在满足 $f(2) < 0$ 的前提下，是否还需要单独解 $\\Delta > 0$，以及 $f(2) < 0$ 展开后是什么不等式？",
        "options": [
          "不需要额外解 $\\Delta > 0$；$f(2) = 4 - 4a + a + 2 = 6 - 3a < 0$",
          "必须额外解 $\\Delta > 0$ 才能保证有两根；$f(2) = 6 - 3a < 0$",
          "不需要额外解 $\\Delta > 0$；$f(2) = 4 - 2a + a + 2 = 6 - a < 0$",
          "必须满足 $f(2) \\le 0$，因为根可以等于 $2$"
        ],
        "correct_index": 0,
        "explanation": "开口向上且 $f(2) < 0$ 时，顶点纵坐标必小于 $0$，自然保证 $\\Delta > 0$；题目要求严格小于 $2$ 和大于 $2$，不能取等号。"
      },
      {
        "role": "final_answer",
        "label": "第三步：写出最终参数范围",
        "prompt": "解 $6 - 3a < 0$，得实数 $a$ 的取值范围是：",
        "options": ["$a > 2$", "$a \\ge 2$", "$a < 2$", "$a > 6$"],
        "correct_index": 0,
        "explanation": "由 $6 - 3a < 0$ 得 $3a > 6$，即 $a > 2$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "把方程的根看成二次函数 $f(x)=x^2-2ax+a+2$ 与 $x$ 轴的交点，画一条开口向上的抛物线，让 $x=2$ 夹在两个交点中间。"},
      {"level": 2, "title": "下一步", "content": "在两个交点之间，开口向上的抛物线函数值一定是负的，因此只需列出 $f(2) < 0$。"},
      {"level": 3, "title": "局部推导", "content": "代入 $x=2$ 得 $f(2)=2^2-2a\\cdot 2+a+2=6-3a$，令其严格小于 $0$ 求解即可。"}
    ]',
    '{"version":1,"title":"二次方程两根分居 2 两侧","type":"solve","topic":"一元二次不等式 · 根的分布","summary":"遇到两根分居某点 $t$ 两侧，优先数形结合：开口向上只需 $f(t)<0$，天然蕴含 $\\Delta>0$。","stem":"已知关于 $x$ 的方程 $x^2 - 2ax + a + 2 = 0$ 的两根分别在 $2$ 的两侧，求 $a$ 的范围。","ans":"$a > 2$","steps":[{"t":"构造开口向上的二次函数","d":"设 $f(x) = x^2 - 2ax + a + 2$，二次项系数 $1 > 0$，抛物线开口向上。","cap":"先画出开口向上的抛物线（以 a = 3 为例）","dur":4.5},{"t":"在数轴上锁定分界点 x = 2","d":"要让两个零点分居 $x=2$ 两侧，抛物线在 $x=2$ 处必须在 $x$ 轴下方，即 $f(2) < 0$。","cap":"当 x = 2 位于两根之间时，点 (2, f(2)) 在 x 轴下方","dur":5},{"t":"验证无需额外列判别式","d":"开口向上且存在一点函数值为负，抛物线必然与 $x$ 轴有两个不同交点，因此 $\\Delta > 0$ 自动满足。","cap":"f(2) = 6 - 3a < 0 自动保证两不等实根，解得 a > 2","dur":5}],"visual":{"kind":"function","xr":[-1,7],"yr":[-5,6],"xl":"x","yl":"y","curves":[{"expr":"x^2 - 6*x + 5","label":"示例 a=3: y = x² − 6x + 5","accent":true,"seg":0}],"vlines":[{"x":2,"label":"分界线 x = 2","seg":1}],"points":[{"x":2,"y":-3,"label":"(2, f(2)) < 0","accent":true,"seg":1},{"x":1,"y":0,"label":"x₁ < 2","seg":2},{"x":5,"y":0,"label":"x₂ > 2","seg":2}],"note":{"text":"核心判据：开口向上 + 两根分居 2 两侧 ⇔ f(2) < 0","seg":2}}}',
    'preset'
  ),
  (
    104, 3, NULL, 'followup', 'deep',
    '开口向下时两根分居 $1$ 两侧（隔日变式 · 3 步）',
    '已知关于 $x$ 的方程 $-x^2 + (m+1)x - m + 2 = 0$ 的两个实根一个小于 $1$、一个大于 $1$，求实数 $m$ 的取值范围。',
    '[
      {
        "role": "strategy",
        "label": "第一步：识别开口方向与判据方向",
        "prompt": "设 $g(x) = -x^2 + (m+1)x - m + 2$，注意二次项系数为 $-1 < 0$。要使两根分居 $1$ 两侧，判据方向应为：",
        "options": [
          "$g(1) > 0$",
          "$g(1) < 0$",
          "$g(1) = 0$",
          "$\\Delta > 0$ 且 $g(1) < 0$"
        ],
        "correct_index": 0,
        "explanation": "开口向下的抛物线在两根之间位于 $x$ 轴上方，所以必须满足 $g(1) > 0$（注意符号反转！）。"
      },
      {
        "role": "key_step",
        "label": "第二步：准确代入计算 $g(1)$",
        "prompt": "把 $x = 1$ 代入 $g(x) = -x^2 + (m+1)x - m + 2$，化简结果是：",
        "options": [
          "$g(1) = -1 + m + 1 - m + 2 = 2$（恒大于 $0$）",
          "$g(1) = 1 + m + 1 - m + 2 = 4$",
          "$g(1) = -1 + 2m + 3 = 2m + 2$",
          "$g(1) = -m + 2$"
        ],
        "correct_index": 0,
        "explanation": "注意 $-x^2$ 在 $x=1$ 处是 $-1$，化简后 $m$ 恰好消去，得 $g(1) = 2 > 0$ 恒成立！"
      },
      {
        "role": "final_answer",
        "label": "第三步：得出最终结论",
        "prompt": "由于 $g(1) = 2 > 0$ 对一切实数 $m$ 均成立，故 $m$ 的取值范围是：",
        "options": ["$m \\in \\mathbb{R}$", "$m > 2$", "$m < 2$", "$\\varnothing$"],
        "correct_index": 0,
        "explanation": "开口向下且 $g(1)=2>0$ 恒成立，因此对任意实数 $m$ 方程都恰有一根小于 $1$、一根大于 $1$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "先看二次项系数是正还是负！开口向下时，两根之间的图像在 $x$ 轴上方还是下方？"},
      {"level": 2, "title": "下一步", "content": "开口向下意味着判据变成 $g(1) > 0$，把 $x=1$ 小心代入展开，留意 $-x^2$ 的负号。"},
      {"level": 3, "title": "局部推导", "content": "$g(1) = -(1^2) + (m+1)\\cdot 1 - m + 2 = 2 > 0$，参数 $m$ 消掉了，说明什么？"}
    ]',
    '{"version":1,"title":"开口向下的根分布判据","type":"solve","topic":"一元二次不等式 · 根的分布","summary":"二次项系数为负时抛物线开口向下，两根分居 $1$ 两侧等价于 $g(1) > 0$，切忌照搬开口向上的 $f(1)<0$。","stem":"已知 $-x^2 + (m+1)x - m + 2 = 0$ 的两根分居 $1$ 两侧，求 $m$ 的范围。","ans":"$m \\in \\mathbb{R}$","steps":[{"t":"先判开口方向","d":"二次项系数为 $-1 < 0$，抛物线开口向下。两根之间的函数值为正，因此判据为 $g(1) > 0$。","cap":"开口向下时，两根之间的抛物线拱在 x 轴上方","dur":4.5},{"t":"代入 x = 1 并核对符号","d":"$g(1) = -1 + (m+1) - m + 2 = 2$，注意 $m$ 与 $-m$ 抵消，结果恒等于 $2$。","cap":"x = 1 处函数值恒为 2 > 0，与 m 无关","dur":5},{"t":"得出结论","d":"因为开口向下且 $g(1)=2>0$ 恒成立，对任意实数 $m$ 均满足题意，故 $m \\in \\mathbb{R}$。","cap":"无论 m 取何值，抛物线总在 x = 1 两侧各交 x 轴一次","dur":4.5}],"visual":{"kind":"function","xr":[-3,5],"yr":[-5,5],"xl":"x","yl":"y","curves":[{"expr":"-x^2 + 2*x + 1","label":"示例 m=1: y = −x² + 2x + 1","accent":true,"seg":0}],"vlines":[{"x":1,"label":"分界线 x = 1","seg":1}],"points":[{"x":1,"y":2,"label":"(1, 2) > 0 恒成立","accent":true,"seg":1}],"note":{"text":"口诀：先看开口方向，再定分界点符号","seg":2}}}',
    'preset'
  ),
  (
    105, 5, NULL, 'immediate', 'deep',
    '含参区间子集与空集分类（深度 3 步 · 含视频讲解）',
    '已知集合 $A = \\{x \\mid m - 1 \\le x \\le 2m + 1\\}$，$B = \\{x \\mid -2 \\le x \\le 5\\}$，若 $A \\subseteq B$，求实数 $m$ 的取值范围。',
    '[
      {
        "role": "strategy",
        "label": "第一步：划分讨论分支",
        "prompt": "看到含参集合 $A \\subseteq B$，为避免漏解，必须先分成哪两类讨论？",
        "options": [
          "分 $A = \\varnothing$ 与 $A \\neq \\varnothing$ 两类讨论",
          "分 $m > 0$ 与 $m \\le 0$ 两类讨论",
          "直接列 $-2 \\le m-1$ 且 $2m+1 \\le 5$ 即可，无需分类",
          "只需检验端点 $m-1 = -2$ 和 $2m+1 = 5$"
        ],
        "correct_index": 0,
        "explanation": "空集是任何集合的子集！当左端点大于右端点时 $A = \\varnothing$，天然满足 $A \\subseteq B$。"
      },
      {
        "role": "key_step",
        "label": "第二步：分别列不等式组",
        "prompt": "两类情形对应的不等式条件分别是：",
        "options": [
          "① $A=\\varnothing$: $m-1 > 2m+1$；② $A\\neq\\varnothing$: $m-1 \\le 2m+1$ 且 $-2 \\le m-1$ 且 $2m+1 \\le 5$",
          "① $A=\\varnothing$: $m-1 \\ge 2m+1$；② $A\\neq\\varnothing$: $-2 < m-1$ 且 $2m+1 < 5$",
          "① $A=\\varnothing$: $m-1 > 2m+1$；② $A\\neq\\varnothing$: $-2 \\le m-1$ 或 $2m+1 \\le 5$",
          "只需 $-2 \\le m-1 \\le 2m+1 \\le 5$"
        ],
        "correct_index": 0,
        "explanation": "因为 $A$ 是闭区间，只有严格 $m-1 > 2m+1$ 才是空集；非空时需同时满足左右端点落在 $[-2, 5]$ 内（含端点）。"
      },
      {
        "role": "final_answer",
        "label": "第三步：合并两类结果的并集",
        "prompt": "由 ① 得 $m < -2$，由 ② 得 $-1 \\le m \\le 2$，合并后 $m$ 的取值范围是：",
        "options": [
          "$(-\\infty, -2) \\cup [-1, 2]$",
          "$[-1, 2]$",
          "$(-\\infty, -2] \\cup [-1, 2]$",
          "$(-\\infty, 2]$"
        ],
        "correct_index": 0,
        "explanation": "当 $m=-2$ 时，$A=[-3, -3]=\\{-3\\} \\not\\subseteq [-2, 5]$，所以 $-2$ 必须是开端点；最终为 $(-\\infty, -2) \\cup [-1, 2]$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "含参子集问题最容易漏掉的一种特殊集合是什么？它在什么时候出现？"},
      {"level": 2, "title": "下一步", "content": "分两类：① $A = \\varnothing$，即 $m-1 > 2m+1$；② $A \\neq \\varnothing$，区间两端点均落在 $[-2, 5]$ 内。"},
      {"level": 3, "title": "局部推导", "content": "① 解得 $m < -2$；② 解 $-2 \\le m-1 \\le 2m+1 \\le 5$ 得 $-1 \\le m \\le 2$，最后取并集并核验 $m=-2$。"}
    ]',
    '{"version":1,"title":"含参子集与空集分类","type":"solve","topic":"集合 · 空集与非空集分类","summary":"遇到 $A \\subseteq B$，第一时间检查 $A$ 能否为空集，再检验边界端点能否取等。","stem":"已知 $A=[m-1, 2m+1]$，$B=[-2, 5]$，若 $A \\subseteq B$，求 $m$ 的范围。","ans":"$(-\\infty, -2) \\cup [-1, 2]$","steps":[{"t":"先处理空集分支 A = ∅","d":"当左端点严格大于右端点，即 $m-1 > 2m+1 \\Rightarrow m < -2$ 时，$A = \\varnothing$，满足 $A \\subseteq B$。","cap":"m < −2 时区间退化为空集，自动是 B 的子集","dur":4.5},{"t":"再处理非空分支 A ≠ ∅","d":"需满足 $m-1 \\le 2m+1$ 且 $-2 \\le m-1$ 且 $2m+1 \\le 5$，解得 $-1 \\le m \\le 2$。","cap":"非空时必须同时满足 m ≥ −2、m ≥ −1、m ≤ 2，取交集得 [−1, 2]","dur":5},{"t":"数轴合并并核对临界点 m = −2","d":"合并两类得 $m < -2$ 或 $-1 \\le m \\le 2$。验算 $m=-2$：$A=\\{-3\\}\\not\\subseteq B$，故 $-2$ 为空心。","cap":"最终解集为 (−∞, −2) ∪ [−1, 2]","dur":5}],"visual":{"kind":"numberline","range":[-5,4],"ticks":[-5,-4,-3,-2,-1,0,1,2,3,4],"intervals":[{"from":null,"to":-2,"left":"inf","right":"open","row":-48,"label":"A = ∅: m < −2","accent":true,"seg":0},{"from":-1,"to":2,"left":"closed","right":"closed","row":-96,"label":"A ≠ ∅: −1 ≤ m ≤ 2","accent":true,"seg":1}],"note":{"text":"验算 m = −2 时 A = {−3} ∉ B，所以 −2 处必须空心","seg":2}}}',
    'preset'
  ),
  (
    106, 5, NULL, 'followup', 'deep',
    '补全漏掉空集的含参子集解（隔日变式 · 3 步）',
    '已知 $A = \\{x \\mid a + 1 < x < 2a - 3\\}$，$B = \\{x \\mid 1 \\le x \\le 7\\}$，且 $A \\subseteq B$。某同学只算了非空情况得到 $[0, 5]$，请帮他纠错并求完整范围。',
    '[
      {
        "role": "strategy",
        "label": "第一步：指出遗漏与开区间空集条件",
        "prompt": "因为 $A$ 是**开区间** $(a+1, 2a-3)$，什么时候 $A = \\varnothing$？",
        "options": [
          "当 $a + 1 \\ge 2a - 3$，即 $a \\le 4$ 时，$A = \\varnothing$",
          "只有 $a + 1 > 2a - 3$，即 $a < 4$ 时，$A = \\varnothing$",
          "开区间永远不可能是空集",
          "当 $a + 1 = 1$ 时 $A = \\varnothing$"
        ],
        "correct_index": 0,
        "explanation": "开区间 $(t, t)$ 不含任何点，所以左端点大于**或等于**右端点时都为空集：$a + 1 \\ge 2a - 3 \\Rightarrow a \\le 4$。"
      },
      {
        "role": "key_step",
        "label": "第二步：核对非空分支条件",
        "prompt": "当 $A \\neq \\varnothing$（即 $a > 4$）时，还需满足 $a+1 \\ge 1$ 且 $2a-3 \\le 7$，解得非空分支范围是：",
        "options": [
          "$4 < a \\le 5$",
          "$0 \\le a \\le 5$",
          "$4 \\le a < 5$",
          "$a \\le 5$"
        ],
        "correct_index": 0,
        "explanation": "$a > 4$、$a \\ge 0$、$a \\le 5$ 取交集，得 $4 < a \\le 5$（注意端点 $5$ 可取，因为 $(6, 7) \\subseteq [1, 7]$）。"
      },
      {
        "role": "final_answer",
        "label": "第三步：合并两类分支",
        "prompt": "合并 $a \\le 4$ 与 $4 < a \\le 5$，实数 $a$ 的完整取值范围是：",
        "options": [
          "$(-\\infty, 5]$",
          "$(-\\infty, 4) \\cup (4, 5]$",
          "$[0, 5]$",
          "$(-\\infty, 5)$"
        ],
        "correct_index": 0,
        "explanation": "$a \\le 4$ 与 $4 < a \\le 5$ 无缝拼接为 $(-\\infty, 5]$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "留意本题 $A$ 是开区间而不是闭区间，当 $a+1 = 2a-3$ 时区间里还有元素吗？"},
      {"level": 2, "title": "下一步", "content": "开区间为空的条件是 $a+1 \\ge 2a-3$；非空时要与 $a > 4$ 取交集。"},
      {"level": 3, "title": "局部推导", "content": "空集得 $a \\le 4$，非空得 $4 < a \\le 5$，合起来就是 $a \\le 5$。"}
    ]',
    '',
    'preset'
  ),
  (
    107, 14, NULL, 'immediate', 'deep',
    '分式不等式与分母排除点（深度 3 步 · 含视频讲解）',
    '解不等式 $\\dfrac{x - 4}{x + 2} \\le 0$。',
    '[
      {
        "role": "strategy",
        "label": "第一步：等价转化（切忌直接去分母）",
        "prompt": "因为不知 $x+2$ 的正负，不能直接两边同乘 $x+2$。正确的等价转化是：",
        "options": [
          "$(x - 4)(x + 2) \\le 0$ 且 $x + 2 \\neq 0$",
          "$(x - 4)(x + 2) \\le 0$",
          "$x - 4 \\le 0$ 且 $x + 2 \\ge 0$",
          "$x - 4 \\le 0$"
        ],
        "correct_index": 0,
        "explanation": "商非正等价于积非正且分母不为 $0$。"
      },
      {
        "role": "key_step",
        "label": "第二步：核对两个临界点的开闭",
        "prompt": "临界点 $x = -2$ 和 $x = 4$ 的开闭状态分别是：",
        "options": [
          "$x = -2$ 空心（分母不能为 $0$），$x = 4$ 实心（分子可为 $0$）",
          "$x = -2$ 和 $x = 4$ 都是实心",
          "$x = -2$ 和 $x = 4$ 都是空心",
          "$x = -2$ 实心，$x = 4$ 空心"
        ],
        "correct_index": 0,
        "explanation": "原不等式含等号，使分子为 $0$ 的 $x=4$ 可取；使分母为 $0$ 的 $x=-2$ 必须挖空。"
      },
      {
        "role": "final_answer",
        "label": "第三步：写出解集",
        "prompt": "该分式不等式的解集为：",
        "options": ["$(-2, 4]$", "$[-2, 4]$", "$(-2, 4)$", "$(-\\infty, -2) \\cup [4, +\\infty)$"],
        "correct_index": 0,
        "explanation": "结合数轴与端点开闭，解集为 $(-2, 4]$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "第一步先写定义域！哪个数会让分母变成 $0$？"},
      {"level": 2, "title": "下一步", "content": "把商小于等于 $0$ 转化成乘积 $(x-4)(x+2) \\le 0$，同时保留 $x \\neq -2$。"},
      {"level": 3, "title": "局部推导", "content": "乘积不等式的解是 $[-2, 4]$，再把分母零点 $-2$ 挖掉即可。"}
    ]',
    '{"version":1,"title":"分式不等式与分母排除点","type":"solve","topic":"一元二次不等式 · 分式不等式","summary":"解含等号的分式不等式，最常踩的坑是把分母零点写成闭区间，务必先标出分母不为 0。","stem":"解不等式 $\\dfrac{x - 4}{x + 2} \\le 0$。","ans":"$(-2, 4]$","steps":[{"t":"先标出定义域限制","d":"分母不为 $0$，即 $x + 2 \\neq 0 \\Rightarrow x \\neq -2$，在数轴上先把 $-2$ 画成空心。","cap":"先锁定分母零点 x ≠ −2（空心）","dur":4.5},{"t":"等价转化为整式乘积","d":"$\\dfrac{x-4}{x+2} \\le 0 \\iff (x-4)(x+2) \\le 0$ 且 $x \\neq -2$，开口向上取两根之间。","cap":"转化为 (x − 4)(x + 2) ≤ 0，区间落在 −2 与 4 之间","dur":4.5},{"t":"核验两端点开闭写出解集","d":"$x = 4$ 使分子为 $0$ 可取（实心）；$x = -2$ 排除（空心），故解集为 $(-2, 4]$。","cap":"最终解集 (−2, 4]：左开右闭","dur":4.5}],"visual":{"kind":"numberline","range":[-4,6],"ticks":[-4,-3,-2,-1,0,1,2,3,4,5,6],"intervals":[{"from":-2,"to":4,"left":"closed","right":"closed","row":-48,"label":"(x−4)(x+2) ≤ 0","accent":false,"seg":1},{"from":-2,"to":4,"left":"open","right":"closed","row":-98,"label":"排除 x = −2 → (−2, 4]","accent":true,"seg":2}],"note":{"text":"口诀：商转积，分母零点永远空心","seg":2}}}',
    'preset'
  ),
  (
    108, 9, NULL, 'immediate', 'basic',
    '基本不等式求最小值并验取等（基础 2 步）',
    '已知 $x > 0$，求 $y = x + \\dfrac{9}{x} + 2$ 的最小值及取等条件。',
    '[
      {
        "role": "key_step",
        "label": "第一步：应用基本不等式并验证「一正二定三相等」",
        "prompt": "因为 $x > 0$，对 $x + \\dfrac{9}{x}$ 使用均值不等式，下界与取等条件分别是：",
        "options": [
          "$x + \\dfrac{9}{x} \\ge 2\\sqrt{x \\cdot \\dfrac{9}{x}} = 6$，当且仅当 $x = \\dfrac{9}{x}$ 即 $x = 3$ 时取等",
          "$x + \\dfrac{9}{x} \\ge 2\\sqrt{9} = 6$，当且仅当 $x = 9$ 时取等",
          "$x + \\dfrac{9}{x} \\ge 9$，当且仅当 $x = 3$ 时取等",
          "$x + \\dfrac{9}{x} \\ge 6$，且 $x = \\pm 3$ 均可取等"
        ],
        "correct_index": 0,
        "explanation": "由 $x > 0$ 知两项均为正，乘积为定值 $9$，当 $x = \\dfrac{9}{x}$ 且 $x > 0$ 即 $x = 3$ 时等号成立。"
      },
      {
        "role": "final_answer",
        "label": "第二步：加上常数项写出最终结果",
        "prompt": "$y = x + \\dfrac{9}{x} + 2$ 的最小值为：",
        "options": ["$6$", "$8$", "$11$", "$5$"],
        "correct_index": 1,
        "explanation": "最小值为 $6 + 2 = 8$（在 $x = 3$ 处取得）。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "先检查 $x$ 和 $\\dfrac{9}{x}$ 是否为正数、乘积是不是定值？"},
      {"level": 2, "title": "下一步", "content": "用 $a+b \\ge 2\\sqrt{ab}$ 算出 $x + \\dfrac{9}{x} \\ge 6$，别忘了最后还有 $+2$。"},
      {"level": 3, "title": "局部推导", "content": "取等条件是 $x = \\dfrac{9}{x} \\Rightarrow x^2 = 9$，结合 $x > 0$ 得 $x = 3$，此时 $y_{\\min} = 6 + 2 = 8$。"}
    ]',
    '',
    'preset'
  ),
  (
    109, 9, NULL, 'followup', 'deep',
    '有限制区间时检验均值不等式等号（隔日变式 · 3 步）',
    '已知 $x \\ge 4$，求函数 $f(x) = x + \\dfrac{9}{x}$ 的最小值。',
    '[
      {
        "role": "strategy",
        "label": "第一步：检验均值不等式的等号是否可达",
        "prompt": "若直接用 $x + \\dfrac{9}{x} \\ge 6$，取等点 $x = 3$ 满足本题的 $x \\ge 4$ 吗？",
        "options": [
          "不满足！$x = 3 \\notin [4, +\\infty)$，等号取不到，必须改用单调性",
          "满足，最小值仍然是 $6$",
          "不满足，所以函数没有最小值",
          "只需要把 $x=3$ 改成 $x=9$"
        ],
        "correct_index": 0,
        "explanation": "均值不等式必须满足「三相等」！当取等点落在定义域之外时，不能直接把 $2\\sqrt{ab}$ 当作最小值。"
      },
      {
        "role": "key_step",
        "label": "第二步：判断对勾函数在 $[4, +\\infty)$ 上的单调性",
        "prompt": "对勾函数 $f(x) = x + \\dfrac{9}{x}$ 在 $(0, 3]$ 上递减，在 $[3, +\\infty)$ 上如何变化？",
        "options": [
          "在 $[3, +\\infty)$ 上单调递增，因此在 $[4, +\\infty)$ 上也单调递增",
          "在 $[3, +\\infty)$ 上单调递减",
          "在 $[4, +\\infty)$ 上先减后增",
          "在 $[4, +\\infty)$ 上是常数"
        ],
        "correct_index": 0,
        "explanation": "对勾函数 $x + \\dfrac{a}{x}\\ (a>0)$ 在 $[\\sqrt{a}, +\\infty)$ 上单调递增，故最小值在左端点 $x = 4$ 处取得。"
      },
      {
        "role": "final_answer",
        "label": "第三步：代入端点求最小值",
        "prompt": "代入 $x = 4$，得 $f(x)$ 的最小值为：",
        "options": ["$\\dfrac{25}{4}$", "$6$", "$\\dfrac{13}{2}$", "$7$"],
        "correct_index": 0,
        "explanation": "$f(4) = 4 + \\dfrac{9}{4} = \\dfrac{25}{4}$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "如果套用基本不等式得到最小值 $6$，是在 $x$ 等于几的时候取到的？这个 $x$ 在题目范围内吗？"},
      {"level": 2, "title": "下一步", "content": "$x=3$ 不在 $[4, +\\infty)$ 内，画出对勾函数 $y = x + \\dfrac{9}{x}$ 在 $x \\ge 3$ 这一段的走势。"},
      {"level": 3, "title": "局部推导", "content": "$f(x)$ 在 $[4, +\\infty)$ 上严格递增，所以最小值就是 $f(4) = 4 + \\dfrac{9}{4}$。"}
    ]',
    '{"version":1,"title":"等号取不到时改用对勾函数单调性","type":"solve","topic":"基本不等式 · 等号可达性","summary":"基本不等式最经典的陷阱就是忘了验证等号是否在定义域内。取不到等号时，立刻切换到对勾函数单调性。","stem":"已知 $x \\ge 4$，求 $f(x) = x + \\dfrac{9}{x}$ 的最小值。","ans":"$\\dfrac{25}{4}$","steps":[{"t":"先验均值不等式取等点","d":"$x + \\dfrac{9}{x} \\ge 6$ 的取等条件是 $x = 3$，但题目限制 $x \\ge 4$，取等点不在定义域内。","cap":"最低点 (3, 6) 落在允许区间 x ≥ 4 之外","dur":4.5},{"t":"观察对勾函数在 [4, +∞) 的单调性","d":"$f(x) = x + \\dfrac{9}{x}$ 在 $[3, +\\infty)$ 上单调递增，因此在 $[4, +\\infty)$ 上一直上升。","cap":"在 x ≥ 4 区域内曲线单调递增，最低处必在左端点 x = 4","dur":5},{"t":"计算左端点函数值","d":"代入 $x = 4$，得 $f_{\\min} = f(4) = 4 + \\dfrac{9}{4} = \\dfrac{25}{4}$。","cap":"最小值在 x = 4 处取得，为 25/4 = 6.25","dur":4.5}],"visual":{"kind":"function","xr":[0.5,8],"yr":[4,12],"xl":"x","yl":"y","curves":[{"expr":"x + 9/x","label":"y = x + 9/x","accent":true,"seg":0}],"vlines":[{"x":4,"label":"定义域起点 x = 4","seg":1}],"points":[{"x":3,"y":6,"label":"理论最低点 (3, 6) 不可取","seg":0},{"x":4,"y":6.25,"label":"实际最小值 (4, 25/4)","accent":true,"seg":2}],"note":{"text":"铁律：用均值不等式前先验等号能否取到","seg":2}}}',
    'preset'
  ),
  (
    110, 4, NULL, 'immediate', 'basic',
    '韦达定理求倒数和并验判别式（基础 2 步）',
    '已知方程 $x^2 - mx + m + 3 = 0$ 有两个不相等的实数根 $x_1, x_2$，且 $\\dfrac{1}{x_1} + \\dfrac{1}{x_2} = \\dfrac{2}{5}$，求实数 $m$ 的值。',
    '[
      {
        "role": "key_step",
        "label": "第一步：通分代入韦达定理并列验参条件",
        "prompt": "将 $\\dfrac{1}{x_1} + \\dfrac{1}{x_2} = \\dfrac{x_1 + x_2}{x_1 x_2}$ 代入韦达定理，并结合「两不等实根」验参，正确的是：",
        "options": [
          "$\\dfrac{m}{m + 3} = \\dfrac{2}{5}$ 且必须检验 $\\Delta = m^2 - 4(m + 3) > 0$",
          "$\\dfrac{-m}{m + 3} = \\dfrac{2}{5}$，解出 $m$ 即可无需检验",
          "$\\dfrac{m + 3}{m} = \\dfrac{2}{5}$ 且 $\\Delta \\ge 0$",
          "$\\dfrac{m}{m + 3} = \\dfrac{2}{5}$ 且只需 $m + 3 \\neq 0$"
        ],
        "correct_index": 0,
        "explanation": "由韦达定理 $x_1 + x_2 = m, x_1 x_2 = m + 3$；解出 $m$ 后必须代入 $\\Delta > 0$ 检验是否存在两个不等实根。"
      },
      {
        "role": "final_answer",
        "label": "第二步：求解并验参",
        "prompt": "解 $\\dfrac{m}{m + 3} = \\dfrac{2}{5}$ 得 $m = 2$，代入 $\\Delta = 2^2 - 4 \\times 5 = -16 < 0$，因此本题结论是：",
        "options": [
          "无解（$m = 2$ 不满足 $\\Delta > 0$，应舍去）",
          "$m = 2$",
          "$m = -2$",
          "$m = 6$"
        ],
        "correct_index": 0,
        "explanation": "这就是韦达定理最易踩的坑：$m=2$ 时方程无实根，必须舍去，故满足条件的实数 $m$ 不存在！"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "先把 $\\dfrac{1}{x_1} + \\dfrac{1}{x_2}$ 通分，用 $x_1+x_2$ 和 $x_1 x_2$ 表示，算完后千万别忘了检查判别式！"},
      {"level": 2, "title": "下一步", "content": "$\\dfrac{x_1+x_2}{x_1 x_2} = \\dfrac{m}{m+3} = \\dfrac{2}{5}$，解出 $m$ 后代入 $\\Delta = m^2 - 4(m+3)$。"},
      {"level": 3, "title": "局部推导", "content": "解得 $m = 2$，但 $\\Delta = 4 - 20 = -16 < 0$，说明此时方程根本没有实根。"}
    ]',
    '',
    'preset'
  ),
  (
    111, 7, NULL, 'immediate', 'basic',
    '用反例双向判定充分性与必要性（基础 2 步）',
    '设 $x \\in \\mathbb{R}$，则「$x > 2$」是「$x^2 > 4$」的什么条件？',
    '[
      {
        "role": "key_step",
        "label": "第一步：分别检验两个推出方向",
        "prompt": "判断 $p: x > 2$ 与 $q: x^2 > 4$ 的双向推出关系，正确的是：",
        "options": [
          "$p \\Rightarrow q$ 成立；$q \\not\\Rightarrow p$（反例：$x = -3$ 满足 $x^2 > 4$ 但不满足 $x > 2$）",
          "$p \\Rightarrow q$ 与 $q \\Rightarrow p$ 都成立",
          "$p \\not\\Rightarrow q$；$q \\Rightarrow p$ 成立",
          "两个方向都不成立"
        ],
        "correct_index": 0,
        "explanation": "$x > 2$ 必有 $x^2 > 4$；反之 $x^2 > 4$ 等价于 $x > 2$ 或 $x < -2$，取 $x = -3$ 即可推翻 $q \\Rightarrow p$。"
      },
      {
        "role": "final_answer",
        "label": "第二步：写出充分必要结论",
        "prompt": "因此「$x > 2$」是「$x^2 > 4$」的：",
        "options": ["充分不必要条件", "必要不充分条件", "充要条件", "既不充分也不必要条件"],
        "correct_index": 0,
        "explanation": "前推后成立（充分），后推前不成立（不必要），所以是充分不必要条件。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "把「推出」拆成两题来做：先看 $x > 2$ 能不能推出 $x^2 > 4$，再看反过来有没有负数反例。"},
      {"level": 2, "title": "下一步", "content": "满足 $x^2 > 4$ 的解集是 $(-\\infty, -2) \\cup (2, +\\infty)$，它比 $(2, +\\infty)$ 更大。"},
      {"level": 3, "title": "局部推导", "content": "小范围推大范围：$(2, +\\infty) \\subsetneq (-\\infty, -2) \\cup (2, +\\infty)$，故为充分不必要条件。"}
    ]',
    '',
    'preset'
  ),
  (
    112, 8, NULL, 'immediate', 'basic',
    '绝对值和的最小值与含参不等式（基础 2 步）',
    '若不等式 $|x - 1| + |x + 3| \\ge a$ 对一切实数 $x$ 恒成立，求实数 $a$ 的取值范围。',
    '[
      {
        "role": "key_step",
        "label": "第一步：求 $|x - 1| + |x + 3|$ 的最小值",
        "prompt": "利用数轴几何意义（点 $x$ 到 $1$ 和 $-3$ 的距离之和），$|x - 1| + |x + 3|$ 的最小值是：",
        "options": ["$4$（当 $-3 \\le x \\le 1$ 时取得）", "$2$（当 $x = 1$ 时取得）", "$3$", "$0$"],
        "correct_index": 0,
        "explanation": "两点 $1$ 与 $-3$ 之间的距离为 $|1 - (-3)| = 4$，当 $x$ 落在 $[-3, 1]$ 之间时距离之和恒为 $4$。"
      },
      {
        "role": "final_answer",
        "label": "第二步：转化恒成立条件",
        "prompt": "要使 $|x - 1| + |x + 3| \\ge a$ 恒成立，只需 $a$ 满足：",
        "options": ["$a \\le 4$", "$a < 4$", "$a \\ge 4$", "$a > 4$"],
        "correct_index": 0,
        "explanation": "恒成立只需最小值 $\\ge a$，即 $4 \\ge a$，所以 $a \\le 4$。"
      }
    ]',
    '[
      {"level": 1, "title": "启发", "content": "$|x-1|+|x+3|$ 在数轴上表示点 $x$ 到哪两个点的距离之和？"},
      {"level": 2, "title": "下一步", "content": "由三角不等式 $|x-1|+|x+3| \\ge |(x-1)-(x+3)| = 4$。"},
      {"level": 3, "title": "局部推导", "content": "最小值是 $4$，原不等式含等号 $\\ge a$，所以 $a$ 可以等于 $4$。"}
    ]',
    '',
    'preset'
  );
