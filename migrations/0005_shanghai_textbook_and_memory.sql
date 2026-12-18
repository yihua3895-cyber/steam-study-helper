-- 0005: 沪教版教材知识库（+FTS5）、对话讲思路变式 Rubric、L2/L3 分层记忆与前置依赖

-- 1. 扩展 knowledge_points，严格对齐沪教版《普通高中教科书·数学 必修第一册》（2020 版）
ALTER TABLE knowledge_points ADD COLUMN book TEXT NOT NULL DEFAULT '沪教版·必修第一册';
ALTER TABLE knowledge_points ADD COLUMN chapter_code TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_points ADD COLUMN section_code TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_points ADD COLUMN section_name TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_points ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

-- 第1章 集合与逻辑（1.1 集合初步、1.2 常用逻辑用语）
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第1章 集合与逻辑', chapter_code='第1章', section_code='1.1', section_name='集合初步', sort_order=110 WHERE id=11;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第1章 集合与逻辑', chapter_code='第1章', section_code='1.1', section_name='集合初步', sort_order=112 WHERE id=12;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第1章 集合与逻辑', chapter_code='第1章', section_code='1.1', section_name='集合初步', sort_order=114 WHERE id=5;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第1章 集合与逻辑', chapter_code='第1章', section_code='1.1', section_name='集合初步', sort_order=116 WHERE id=6;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第1章 集合与逻辑', chapter_code='第1章', section_code='1.2', section_name='常用逻辑用语', sort_order=120 WHERE id=7;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第1章 集合与逻辑', chapter_code='第1章', section_code='1.2', section_name='常用逻辑用语', sort_order=122 WHERE id=13;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第1章 集合与逻辑', chapter_code='第1章', section_code='1.2', section_name='常用逻辑用语', sort_order=124 WHERE id=10;

-- 第2章 等式与不等式（2.1 等式与不等式的性质、2.2 不等式的求解、2.3 基本不等式及其应用）
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.1', section_name='等式与不等式的性质', sort_order=210 WHERE id=4;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.1', section_name='等式与不等式的性质', sort_order=212 WHERE id=28;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.2', section_name='不等式的求解', sort_order=220 WHERE id=3;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.2', section_name='不等式的求解', sort_order=222 WHERE id=14;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.2', section_name='不等式的求解', sort_order=224 WHERE id=15;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.2', section_name='不等式的求解', sort_order=226 WHERE id=16;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.2', section_name='不等式的求解', sort_order=228 WHERE id=8;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.3', section_name='基本不等式及其应用', sort_order=230 WHERE id=9;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.3', section_name='基本不等式及其应用', sort_order=232 WHERE id=17;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第2章 等式与不等式', chapter_code='第2章', section_code='2.3', section_name='基本不等式及其应用', sort_order=234 WHERE id=18;

-- 第3章 幂、指数与对数（3.1 幂与指数、3.2 对数）
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第3章 幂、指数与对数', chapter_code='第3章', section_code='3.1', section_name='幂与指数', sort_order=310 WHERE id=23;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第3章 幂、指数与对数', chapter_code='第3章', section_code='3.2', section_name='对数', sort_order=320 WHERE id=1;

-- 第4章 幂函数、指数函数与对数函数（4.1 幂函数、4.2 指数函数、4.3 对数函数）
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第4章 幂函数、指数函数与对数函数', chapter_code='第4章', section_code='4.1', section_name='幂函数', sort_order=410 WHERE id=2;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第4章 幂函数、指数函数与对数函数', chapter_code='第4章', section_code='4.1', section_name='幂函数', sort_order=412 WHERE id=27;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第4章 幂函数、指数函数与对数函数', chapter_code='第4章', section_code='4.2', section_name='指数函数', sort_order=420 WHERE id=24;

-- 第5章 函数的概念、性质及应用（5.1 函数、5.2 函数的基本性质、5.3 函数的应用、5.4 反函数）
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第5章 函数的概念、性质及应用', chapter_code='第5章', section_code='5.1', section_name='函数', sort_order=510 WHERE id=19;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第5章 函数的概念、性质及应用', chapter_code='第5章', section_code='5.2', section_name='函数的基本性质', sort_order=520 WHERE id=20;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第5章 函数的概念、性质及应用', chapter_code='第5章', section_code='5.2', section_name='函数的基本性质', sort_order=522 WHERE id=21;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第5章 函数的概念、性质及应用', chapter_code='第5章', section_code='5.2', section_name='函数的基本性质', sort_order=524 WHERE id=22;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第5章 函数的概念、性质及应用', chapter_code='第5章', section_code='5.3', section_name='函数的应用', sort_order=530 WHERE id=25;
UPDATE knowledge_points SET book='沪教版·必修第一册', chapter='第5章 函数的概念、性质及应用', chapter_code='第5章', section_code='5.3', section_name='函数的应用', sort_order=532 WHERE id=26;

-- 补全沪教版特色小节（4.3 对数函数、5.4 反函数）
INSERT OR IGNORE INTO knowledge_points (id, chapter, name, book, chapter_code, section_code, section_name, sort_order) VALUES
  (29, '第4章 幂函数、指数函数与对数函数', '利用对数函数定义域（真数大于 0）与底数分类解对数不等式', '沪教版·必修第一册', '第4章', '4.3', '对数函数', 430),
  (30, '第5章 函数的概念、性质及应用', '理解反函数存在条件，求反函数并准确写出其定义域（原函数值域）', '沪教版·必修第一册', '第5章', '5.4', '反函数', 540);

-- 2. 沪教版教材知识库表 + SQLite FTS5 全文检索索引
CREATE TABLE textbook_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book TEXT NOT NULL DEFAULT '沪教版·必修第一册',
  chapter_code TEXT NOT NULL,
  chapter_name TEXT NOT NULL,
  section_code TEXT NOT NULL,
  section_name TEXT NOT NULL,
  kp_id INTEGER REFERENCES knowledge_points(id) ON DELETE SET NULL,
  entry_type TEXT NOT NULL
    CHECK (entry_type IN ('definition', 'theorem', 'example', 'caution', 'summary')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  page_ref TEXT NOT NULL DEFAULT '',
  scope_guard TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_textbook_section ON textbook_entries(book, section_code, sort_order);
CREATE INDEX idx_textbook_kp ON textbook_entries(kp_id);

CREATE VIRTUAL TABLE textbook_entries_fts USING fts5(
  title,
  content,
  section_name,
  content='textbook_entries',
  content_rowid='id'
);

CREATE TRIGGER textbook_entries_ai AFTER INSERT ON textbook_entries BEGIN
  INSERT INTO textbook_entries_fts(rowid, title, content, section_name)
  VALUES (new.id, new.title, new.content, new.section_name);
END;

CREATE TRIGGER textbook_entries_ad AFTER DELETE ON textbook_entries BEGIN
  INSERT INTO textbook_entries_fts(textbook_entries_fts, rowid, title, content, section_name)
  VALUES ('delete', old.id, old.title, old.content, old.section_name);
END;

CREATE TRIGGER textbook_entries_au AFTER UPDATE ON textbook_entries BEGIN
  INSERT INTO textbook_entries_fts(textbook_entries_fts, rowid, title, content, section_name)
  VALUES ('delete', old.id, old.title, old.content, old.section_name);
  INSERT INTO textbook_entries_fts(rowid, title, content, section_name)
  VALUES (new.id, new.title, new.content, new.section_name);
END;

-- 预置沪教版《普通高中教科书·数学 必修第一册》权威教材条目（覆盖全书 5 章 14 节）
INSERT OR IGNORE INTO textbook_entries (id, book, chapter_code, chapter_name, section_code, section_name, kp_id, entry_type, title, content, page_ref, scope_guard, sort_order) VALUES
  (1, '沪教版·必修第一册', '第1章', '集合与逻辑', '1.1', '集合初步', 5, 'definition',
   '子集与空集规定',
   '如果集合 $A$ 的每一个元素都是集合 $B$ 的元素，称 $A$ 是 $B$ 的子集，记作 $A \\subseteq B$。规定：空集 $\\varnothing$ 是任何集合的子集（$\\varnothing \\subseteq B$），是任何非空集合的真子集。处理含参区间 $A \\subseteq B$ 时，必须先讨论 $A = \\varnothing$ 的情形。',
   '必修第一册 1.1 节', '严格区分 ∈（元素与集合）与 ⊆（集合与集合）；空集闭区间条件为左>右，开区间为左≥右', 110),
  (2, '沪教版·必修第一册', '第1章', '集合与逻辑', '1.1', '集合初步', 11, 'caution',
   '集合元素的确定性与互异性',
   '集合中的元素具有确定性、互异性和无序性。遇到含参集合（如 $\\{1, a, a^2\\}$）求参数值时，解出参数后必须回代检验任意两元素是否相等，违背互异性的解必须舍去。',
   '必修第一册 1.1 节', '解出参数必须回代检验互异性', 112),
  (3, '沪教版·必修第一册', '第1章', '集合与逻辑', '1.2', '常用逻辑用语', 7, 'definition',
   '充分条件、必要条件与充要条件',
   '若命题 $\\alpha \\Rightarrow \\beta$ 成立，称 $\\alpha$ 是 $\\beta$ 的充分条件，$\\beta$ 是 $\\alpha$ 的必要条件。判定时应双向分别检验：证成立需推理，证不成立只需举出一个满足前提却不满足结论的边界反例。',
   '必修第一册 1.2 节', '用集合包含关系辅助判断：小范围推出大范围', 120),
  (4, '沪教版·必修第一册', '第2章', '等式与不等式', '2.1', '等式与不等式的性质', 4, 'theorem',
   '一元二次方程根与系数的关系（韦达定理）',
   '一元二次方程 $ax^2+bx+c=0\\ (a\\neq 0)$ 当且仅当 $\\Delta = b^2 - 4ac \\ge 0$ 时有实根（$\\Delta > 0$ 时有两个不相等实根），且两根满足 $x_1+x_2 = -\\dfrac{b}{a},\\ x_1x_2 = \\dfrac{c}{a}$。凡涉及实根前提的参数题，用韦达定理求出参数后必须回代检验 $\\Delta$ 的符号。',
   '必修第一册 2.1 节', '使用韦达定理求参前/后必须显式检验判别式 Δ > 0（或 ≥ 0）', 210),
  (5, '沪教版·必修第一册', '第2章', '等式与不等式', '2.2', '不等式的求解', 3, 'example',
   '一元二次方程根的分布与二次函数符号',
   '利用二次函数 $f(x)=ax^2+bx+c$ 图像判断两根与分界点 $t$ 的位置关系：当 $a > 0$（开口向上）时，两根分居 $t$ 两侧等价于 $f(t) < 0$（此时顶点必在 $x$ 轴下方，自动满足 $\\Delta > 0$）；当 $a < 0$（开口向下）时，等价于 $f(t) > 0$。',
   '必修第一册 2.2 节', '先确认二次项系数正负（开口方向），再定分界点函数值符号', 220),
  (6, '沪教版·必修第一册', '第2章', '等式与不等式', '2.2', '不等式的求解', 14, 'theorem',
   '分式不等式的等价转化',
   '未知分母符号时严禁两边同乘分母去分母。标准等价转化：$\\dfrac{f(x)}{g(x)} > 0 \\iff f(x)g(x) > 0$；$\\dfrac{f(x)}{g(x)} \\le 0 \\iff f(x)g(x) \\le 0$ 且 $g(x) \\neq 0$。分母零点在数轴上永远画空心。',
   '必修第一册 2.2 节', '含等号分式不等式必须单独写出分母不为 0 的排除条件', 222),
  (7, '沪教版·必修第一册', '第2章', '等式与不等式', '2.2', '不等式的求解', 8, 'theorem',
   '绝对值不等式与三角不等式',
   '对任意实数 $a, b$，有 $|a| + |b| \\ge |a \\pm b|$。在数轴上，$|x - x_1| + |x - x_2|$ 表示点 $x$ 到 $x_1, x_2$ 的距离之和，其最小值为 $|x_1 - x_2|$，在 $x$ 介于 $x_1, x_2$ 之间（含端点）时取得。',
   '必修第一册 2.2 节', '高一上优先用数轴几何意义或零点分段讨论，直观且不易漏区间', 228),
  (8, '沪教版·必修第一册', '第2章', '等式与不等式', '2.3', '基本不等式及其应用', 9, 'theorem',
   '基本不等式与「一正、二定、三相等」',
   '对任意正实数 $a, b$，有 $\\dfrac{a+b}{2} \\ge \\sqrt{ab}$，当且仅当 $a = b$ 时等号成立。利用基本不等式求最值必须同时核验三条件：① 各项为正；② 积（或和）为定值；③ 等号成立的自变量取值必须在定义域内。',
   '必修第一册 2.3 节', '高一上未学导数，严禁使用求导法；若等号取不到，应改用函数单调性（如对勾函数）求解', 230),
  (9, '沪教版·必修第一册', '第3章', '幂、指数与对数', '3.1', '幂与指数', 23, 'definition',
   '分数指数幂与有理数指数运算法则',
   '对正实数 $a > 0$，规定 $a^{\\frac{m}{n}} = \\sqrt[n]{a^m}$，$a^{-\\frac{m}{n}} = \\dfrac{1}{\\sqrt[n]{a^m}}$。化简根式与幂混合式时，优先统一化为分数指数幂，注意偶次根式 $\\sqrt[2k]{x^{2k}} = |x|$ 的符号限制。',
   '必修第一册 3.1 节', '注意底数正负限制与偶次开方的绝对值符号', 310),
  (10, '沪教版·必修第一册', '第3章', '幂、指数与对数', '3.2', '对数', 1, 'theorem',
   '对数运算法则与换底公式',
   '当 $a>0, a\\neq 1, M>0, N>0$ 时，有 $\\log_a(MN)=\\log_a M + \\log_a N$、$\\log_a M^k = k\\log_a M$ 及换底公式 $\\log_a b = \\dfrac{\\log_c b}{\\log_c a}$。遇到不同底数对数连乘时，统一换底为常用对数 $\\lg$ 即可前后约分。',
   '必修第一册 3.2 节', '一切对数运算前提为底数 >0 且 ≠1、真数 >0', 320),
  (11, '沪教版·必修第一册', '第4章', '幂函数、指数函数与对数函数', '4.1', '幂函数', 2, 'definition',
   '幂函数的定义与第一象限性质',
   '形如 $y = x^\\alpha$（$\\alpha$ 为常数，注意系数必须为 $1$）的函数称为幂函数。在第一象限内：$\\alpha > 0$ 时单调递增且过 $(0,0),(1,1)$；$\\alpha < 0$ 时单调递减且过 $(1,1)$。结合指数奇偶性可判断整体对称性。',
   '必修第一册 4.1 节', '沪教版先学幂/指/对具体函数再学第5章一般函数性质，讲解应突出图像与定点', 410),
  (12, '沪教版·必修第一册', '第4章', '幂函数、指数函数与对数函数', '4.2', '指数函数', 24, 'theorem',
   '指数函数单调性与数值比较策略',
   '函数 $y = a^x\\ (a>0, a\\neq 1)$ 恒过定点 $(0,1)$；$a>1$ 时在 $\\mathbb{R}$ 上严格递增，$0<a<1$ 时严格递减。比较不同底的指、对、幂数值大小时，常用中间值 $0$ 和 $1$（或 $a^b$ 搭桥）分区间比较。',
   '必修第一册 4.2 节', '底数含参未明范围时必须分 0<a<1 与 a>1 两类讨论', 420),
  (13, '沪教版·必修第一册', '第4章', '幂函数、指数函数与对数函数', '4.3', '对数函数', 29, 'caution',
   '对数不等式必须优先保真数大于 0',
   '函数 $y = \\log_a x$ 的定义域为 $(0, +\\infty)$，恒过定点 $(1,0)$。解 $\\log_a f(x) > \\log_a g(x)$ 时，除按 $a>1$ 或 $0<a<1$ 决定不等号方向外，必须同步列出真数条件 $f(x)>0$ 与 $g(x)>0$。',
   '必修第一册 4.3 节', '先写定义域（真数 > 0），再去对数符号', 430),
  (14, '沪教版·必修第一册', '第5章', '函数的概念、性质及应用', '5.1', '函数', 19, 'definition',
   '函数定义域的常规约束',
   '求未明说定义域的函数解析式定义域，需同时满足：① 分式分母不为 $0$；② 偶次根式被开方数 $\\ge 0$；③ 对数真数 $> 0$；④ 零次幂底数不为 $0$。复合函数 $f(g(x))$ 需保证内层值域落在外层定义域内。',
   '必修第一册 5.1 节', '定义域必须写成集合或区间形式', 510),
  (15, '沪教版·必修第一册', '第5章', '函数的概念、性质及应用', '5.2', '函数的基本性质', 20, 'theorem',
   '函数单调性与奇偶性的判定规范',
   '① 判定奇偶性第一步必须检查定义域是否关于原点对称，若不对称直接判非奇非偶；② 用定义法证单调性按「取值→作差→变形→定号→下结论」五步走；③ 复合函数单调性遵循「同增异减」，且必须限制在定义域内。',
   '必修第一册 5.2 节', '严禁使用导数判定单调性；写多个单调区间时只能用逗号或“和”连接，不能用 ∪', 520),
  (16, '沪教版·必修第一册', '第5章', '函数的概念、性质及应用', '5.3', '函数的应用', 25, 'theorem',
   '函数零点存在定理与二分法',
   '若函数 $y=f(x)$ 在闭区间 $[a,b]$ 上图像连续不断，且 $f(a)f(b) < 0$，则 $f(x)$ 在开区间 $(a,b)$ 内至少存在一个零点。若函数在该区间严格单调，则零点唯一。',
   '必修第一册 5.3 节', '零点是方程的实根（是一个数，不是点坐标）', 530),
  (17, '沪教版·必修第一册', '第5章', '函数的概念、性质及应用', '5.4', '反函数', 30, 'definition',
   '反函数的存在性与求法（沪教版重点）',
   '若函数 $y=f(x)$ 在定义域 $D$ 上满足一一对应（例如严格单调函数），则存在反函数 $y=f^{-1}(x)$。求反函数三步：① 由 $y=f(x)$ 反解出 $x$ 关于 $y$ 的表达式；② 互换 $x, y$；③ 注明反函数定义域（即原函数的值域）。原函数与反函数图像关于直线 $y=x$ 对称。',
   '必修第一册 5.4 节', '求完反函数表达式后，必须写出其定义域（原函数值域），漏写必扣分', 540);

-- 3. 变式题增加核心思路检验清单（rubric_json）+ 对话式讲思路记录表
ALTER TABLE practice_variants ADD COLUMN rubric_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE practice_dialog_turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id INTEGER NOT NULL REFERENCES practice_variants(id) ON DELETE CASCADE,
  attempt_id INTEGER REFERENCES practice_attempts(id) ON DELETE SET NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  verdict TEXT NOT NULL DEFAULT '' CHECK (verdict IN ('', 'pass', 'partial', 'stuck')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_practice_dialog_user_variant ON practice_dialog_turns(user_id, variant_id, id);

-- 为现有预置变式 101~112 补充核心思路检验 Rubric（供对话讲思路 AI 判官使用）
UPDATE practice_variants SET rubric_json = '{"key_ideas":["使用换底公式把三个不同底数的对数统一化为常用对数（或同底对数）的商","前后分子分母约去中间项 lg3、lg5，化简为 log_2 8"],"boundary_checks":["识别 8 = 2^3 得最终值为 3"],"quick_chips":["用换底公式统一成 lg","分子分母交叉约分","化简成 log₂8 = 3"],"reference_solution":"由换底公式得 $\\dfrac{\\lg 3}{\\lg 2}\\cdot\\dfrac{\\lg 5}{\\lg 3}\\cdot\\dfrac{\\lg 8}{\\lg 5} = \\dfrac{\\lg 8}{\\lg 2} = \\log_2 8 = 3$。"}' WHERE id = 101;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["先用换底公式把左边连乘约分合并成单一对数 log_3 m","再根据对数与指数互化求出 m = 3^2"],"boundary_checks":["确认真数 m > 0 符合定义域"],"quick_chips":["换底公式约掉 4 和 7","左边化简为 log₃m = 2","指对互化得 m = 9"],"reference_solution":"连乘约去中间底数 4、7 得 $\\log_3 m = 2$，故 $m = 3^2 = 9$。"}' WHERE id = 102;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["构造二次函数 f(x) = x^2 - 2ax + a + 2，判断抛物线开口向上","将“两根分居 2 两侧”转化为分界点符号条件 f(2) < 0"],"boundary_checks":["明确开口向上且 f(2) < 0 时自动保证判别式 Δ > 0，无需重复列 Δ","因为是严格小于/大于 2，所以 f(2) 严格小于 0 不能取等"],"quick_chips":["构造函数看开口向上","直接列 f(2) < 0","开口向上+f(2)<0 自动满足 Δ>0"],"reference_solution":"设 $f(x)=x^2-2ax+a+2$，开口向上，两根分居 $2$ 两侧等价于 $f(2) = 6 - 3a < 0 \\Rightarrow a > 2$。"}' WHERE id = 103;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["注意二次项系数为 -1 < 0，抛物线开口向下","因此两根分居 1 两侧的判据方向反转为 g(1) > 0"],"boundary_checks":["代入 x=1 时注意 -x^2 为 -1，化简得 g(1)=2>0 与 m 无关，结论为全体实数 R"],"quick_chips":["先看二次项系数 < 0 开口向下","判据反转成 g(1) > 0","代入发现参数 m 消去恒大于 0"],"reference_solution":"开口向下故需 $g(1) > 0$；代入得 $g(1) = -1 + (m+1) - m + 2 = 2 > 0$ 恒成立，因此 $m \\in \\mathbb{R}$。"}' WHERE id = 104;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["遇到含参子集 A ⊆ B，必须先分 A = ∅ 与 A ≠ ∅ 两类讨论","A = ∅ 时左端点严格大于右端点 m-1 > 2m+1；A ≠ ∅ 时两端点均落在 [-2, 5] 内"],"boundary_checks":["两类结果最后取并集","闭区间端点 m = -2 时 A = {-3} ∉ B，故 -2 处为空心端点"],"quick_chips":["分 A = ∅ 和 A ≠ ∅ 两类","空集条件：m-1 > 2m+1","非空条件：-2 ≤ m-1 ≤ 2m+1 ≤ 5","两类取并集并验端点"],"reference_solution":"① $A=\\varnothing \\Rightarrow m-1>2m+1 \\Rightarrow m<-2$；② $A\\neq\\varnothing \\Rightarrow -1\\le m\\le 2$。合并得 $(-\\infty,-2)\\cup[-1,2]$。"}' WHERE id = 105;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["指出该同学漏掉了 A = ∅ 的情形","A 是开区间，空集条件是左端点 ≥ 右端点（a+1 ≥ 2a-3）"],"boundary_checks":["非空分支要同时满足 a > 4 与端点落入 [1, 7]","合并空集与非空分支时注意 a=4 无缝衔接，最终为 a ≤ 5"],"quick_chips":["漏掉了空集情况","开区间空集是左 ≥ 右（含等号）","非空与空集取并集合并"],"reference_solution":"① $A=\\varnothing$ 时 $a+1 \\ge 2a-3 \\Rightarrow a \\le 4$；② $A\\neq\\varnothing$ 时 $4 < a \\le 5$；合并得 $(-\\infty, 5]$。"}' WHERE id = 106;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["不能直接去分母，等价转化为整式乘积 (x-4)(x+2) ≤ 0","同步保留分母不为 0 的限制条件 x ≠ -2"],"boundary_checks":["明确分子零点 x=4 可取（实心），分母零点 x=-2 必须排除（空心）"],"quick_chips":["商转积：(x-4)(x+2) ≤ 0","同步写分母不为 0：x ≠ -2","分子实心、分母空心"],"reference_solution":"等价于 $(x-4)(x+2) \\le 0$ 且 $x \\neq -2$，解集为 $(-2, 4]$。"}' WHERE id = 107;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["利用 x > 0 对 x + 9/x 使用基本不等式得下界 2√9 = 6","最后别忘了加上常数 2"],"boundary_checks":["验证取等条件 x = 9/x 且 x > 0，即 x = 3 在定义域内可以取到"],"quick_chips":["检查一正二定三相等","x + 9/x ≥ 6，再加 2","验证 x = 3 时等号成立"],"reference_solution":"由 $x>0$ 得 $x+\\dfrac{9}{x}+2 \\ge 2\\sqrt{9}+2 = 8$，当且仅当 $x=3$ 时取等。"}' WHERE id = 108;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["先试基本不等式，发现取等点 x = 3 不在定义域 x ≥ 4 内，等号取不到","因此不能直接用 6，改用对勾函数 f(x) = x + 9/x 在 [3, +∞) 上单调递增的性质"],"boundary_checks":["明确在定义域 [4, +∞) 内最小值在左端点 x = 4 处取得（严禁使用求导）"],"quick_chips":["检查取等点 x=3 不在 [4,+∞) 内","等号取不到改用对勾函数单调性","在 [4,+∞) 递增，代入左端点 x=4"],"reference_solution":"基本不等式取等点 $x=3 \\notin [4,+\\infty)$；由对勾函数在 $[3,+\\infty)$ 单调递增，知 $f_{\\min}=f(4)=\\dfrac{25}{4}$。"}' WHERE id = 109;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["将 1/x1 + 1/x2 通分为 (x1+x2)/(x1x2)，代入韦达定理列方程求 m"],"boundary_checks":["必须把求出的 m 回代判别式 Δ = m^2 - 4(m+3) 检验是否满足两不等实根（Δ > 0），发现 Δ < 0 应舍去无解"],"quick_chips":["通分成 (x₁+x₂)/(x₁x₂) 代韦达定理","求出 m 后必须验 Δ > 0","回代 Δ < 0 舍去故无解"],"reference_solution":"$\\dfrac{m}{m+3}=\\dfrac{2}{5} \\Rightarrow m=2$，但 $\\Delta = 4 - 20 = -16 < 0$ 无实根，故无解。"}' WHERE id = 110;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["把充分性与必要性拆成两个方向分别检验：先看 x > 2 能否推出 x^2 > 4，再看反方向"],"boundary_checks":["反向举出负数反例（如 x = -3 满足 x^2 > 4 但不大于 2），判定充分不必要"],"quick_chips":["双向分别检验推出关系","x > 2 能推出 x² > 4","反方向举负数反例 x = -3"],"reference_solution":"$x>2 \\Rightarrow x^2>4$ 成立；反过来取 $x=-3$ 推翻，故为充分不必要条件。"}' WHERE id = 111;
UPDATE practice_variants SET rubric_json = '{"key_ideas":["把恒成立 |x-1|+|x+3| ≥ a 转化为求左侧绝对值和的最小值","利用数轴距离之和或三角不等式求出最小值为 4"],"boundary_checks":["确认原不等式含等号 ≥，故 a 可以取到 4（a ≤ 4）"],"quick_chips":["恒成立转为求最小值 ≥ a","数轴几何意义：到 1 和 -3 距离和最小为 4","检验等号可取：a ≤ 4"],"reference_solution":"$|x-1|+|x+3| \\ge |(x-1)-(x+3)| = 4$，故恒成立只需 $a \\le 4$。"}' WHERE id = 112;

-- 新增 5 道沪教版高频章节预置「讲思路」变式（覆盖第 4、5 章，含沪教版特色 5.4 反函数）
INSERT OR IGNORE INTO practice_variants (id, kp_id, user_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, rubric_json, origin) VALUES
  (
    113, 19, NULL, 'immediate', 'basic',
    '复合含分式与对数的定义域（沪教版 5.1）',
    '求函数 $f(x) = \\dfrac{\\sqrt{4 - x}}{\\ln(x - 1)}$ 的定义域。',
    '[]',
    '[{"level":1,"title":"启发","content":"把解析式里所有有限制的地方逐个列出来：偶次根号、对数真数、以及整个分式的分母！"}]',
    '',
    '{"key_ideas":["逐项列出全部定义域限制：偶次根式 4-x ≥ 0、对数真数 x-1 > 0、分母 ln(x-1) ≠ 0","取三个不等式解集的交集"],"boundary_checks":["千万别漏掉分母不为 0，即 ln(x-1) ≠ 0 推出 x-1 ≠ 1 即 x ≠ 2","结果写成区间或集合形式 (1, 2) ∪ (2, 4]"],"quick_chips":["根号内 4-x ≥ 0","对数真数 x-1 > 0","分母 ln(x-1) ≠ 0 即 x ≠ 2","取交集写区间"],"reference_solution":"需同时满足 $4-x\\ge 0$、$x-1>0$ 且 $\\ln(x-1)\\neq 0$（即 $x\\neq 2$），定义域为 $(1, 2) \\cup (2, 4]$。"}',
    'preset'
  ),
  (
    114, 20, NULL, 'immediate', 'deep',
    '对数复合函数的单调区间（沪教版 5.2 · 含视频讲解）',
    '求函数 $y = \\log_{\\frac{1}{2}}(x^2 - 2x - 3)$ 的单调递增区间。',
    '[]',
    '[{"level":1,"title":"启发","content":"复合函数单调性遵循「同增异减」，但在这之前第一件事必须先求什么？"}]',
    '{"version":1,"title":"对数复合函数单调区间","type":"solve","topic":"沪教版 5.2 · 复合函数单调性","summary":"求对数复合函数单调区间，铁律是「定义域优先，再同增异减」。","stem":"求函数 $y = \\log_{\\frac{1}{2}}(x^2 - 2x - 3)$ 的单调递增区间。","ans":"$(-\\infty, -1)$","steps":[{"t":"第一步先求定义域（真数 > 0）","d":"令 $u = x^2 - 2x - 3 > 0$，即 $(x-3)(x+1) > 0$，得定义域 $(-\\infty, -1) \\cup (3, +\\infty)$。","cap":"先解真数 x² - 2x - 3 > 0，锁定定义域 (-∞,-1) ∪ (3,+∞)","dur":4.5},{"t":"再用「同增异减」定内层单调性","d":"外层 $y=\\log_{\\frac{1}{2}} u$ 底数在 $(0,1)$ 内单调递减，要使复合函数递增，需内层 $u(x)$ 单调递减。","cap":"外层递减，要使整体递增，内层必须递减（异增）","dur":5},{"t":"在定义域内截取单调递减区间","d":"抛物线 $u=x^2-2x-3$ 对称轴为 $x=1$，在 $(-\\infty, 1]$ 上递减，与定义域取交集得 $(-\\infty, -1)$。","cap":"与定义域取交集，最终增区间为 (-∞, -1)","dur":5}],"visual":{"kind":"function","xr":[-3,5],"yr":[-5,6],"xl":"x","yl":"y","curves":[{"expr":"x^2 - 2*x - 3","label":"内层 u = x² - 2x - 3","accent":true,"seg":0}],"vlines":[{"x":1,"label":"对称轴 x = 1","seg":1}],"points":[{"x":-1,"y":0,"label":"(-1, 0) 空心","open":true,"accent":true,"seg":0},{"x":3,"y":0,"label":"(3, 0) 空心","open":true,"seg":0}],"note":{"text":"铁律：先求真数 > 0 的定义域，再套同增异减","seg":2}}}',
    '{"key_ideas":["第一步先求定义域：令真数 x^2 - 2x - 3 > 0，得 x < -1 或 x > 3","利用复合函数「同增异减」：外层底数 1/2 ∈ (0,1) 递减，要让复合函数递增，需要内层二次函数递减"],"boundary_checks":["内层递减区间 (-∞, 1] 必须与定义域取交集，最终单调递增区间为 (-∞, -1)（严禁用导数）"],"quick_chips":["先求定义域：真数 > 0","外层底数 1/2 递减，由同增异减需内层递减","内层递减区间与定义域取交集"],"reference_solution":"定义域为 $(-\\infty,-1)\\cup(3,+\\infty)$；外层递减故需内层 $u=x^2-2x-3$ 递减，与定义域取交集得 $(-\\infty,-1)$。"}',
    'preset'
  ),
  (
    115, 24, NULL, 'immediate', 'basic',
    '巧用中间值比较指对幂大小（沪教版 4.2/4.3）',
    '比较 $a = 2^{0.3}$、$b = 0.3^2$、$c = \\log_{0.3} 2$ 三个数的大小关系。',
    '[]',
    '[{"level":1,"title":"启发","content":"三个数底数和形式都不同，试着用 0 和 1 两个分界线把它们各自框进不同区间！"}]',
    '',
    '{"key_ideas":["选取中间值 0 和 1 作为分界点，分别估计 a、b、c 的范围","a = 2^0.3 > 2^0 = 1；0 < b = 0.3^2 < 1；c = log_{0.3} 2 < log_{0.3} 1 = 0"],"boundary_checks":["利用指数/对数函数单调性说明与 0、1 比较的依据，得出 a > b > c"],"quick_chips":["找中间值 0 和 1 搭桥","a > 1，0 < b < 1，c < 0","由单调性得 a > b > c"],"reference_solution":"$a = 2^{0.3} > 2^0 = 1$，$0 < b = 0.3^2 = 0.09 < 1$，$c = \\log_{0.3} 2 < \\log_{0.3} 1 = 0$，故 $a > b > c$。"}',
    'preset'
  ),
  (
    116, 29, NULL, 'immediate', 'deep',
    '解对数不等式并守住真数底线（沪教版 4.3）',
    '解不等式 $\\log_{\\frac{1}{2}}(2x - 1) > \\log_{\\frac{1}{2}}(x + 2)$。',
    '[]',
    '[{"level":1,"title":"启发","content":"去掉对数符号前，有两件必须同时注意的事：单调性（不等号变不变向）和真数范围！"}]',
    '',
    '{"key_ideas":["外层底数 1/2 ∈ (0,1) 单调递减，去掉对数符号时不等号必须反向为 2x - 1 < x + 2","同步列出两个真数均大于 0 的条件：2x - 1 > 0 且 x + 2 > 0"],"boundary_checks":["取三个不等式交集得 1/2 < x < 3，不能漏掉真数大于 0 导致解成 x < 3"],"quick_chips":["底数 1/2 递减，去对数变号","同时列真数 > 0：2x-1 > 0 且 x+2 > 0","取交集得 (1/2, 3)"],"reference_solution":"等价于 $0 < 2x - 1 < x + 2$，解得 $\\dfrac{1}{2} < x < 3$。"}',
    'preset'
  ),
  (
    117, 30, NULL, 'immediate', 'deep',
    '求函数反函数并写明定义域（沪教版 5.4）',
    '求函数 $f(x) = \\sqrt{x - 1} + 2\\ (x \\ge 1)$ 的反函数 $f^{-1}(x)$。',
    '[]',
    '[{"level":1,"title":"启发","content":"求反函数按沪教版三步走：反解 x、互换 x 与 y，最后最容易丢分的一步是什么？"}]',
    '',
    '{"key_ideas":["先由 y = √(x-1) + 2 反解出 x = (y - 2)^2 + 1","互换 x、y 得到表达式 f^{-1}(x) = (x - 2)^2 + 1"],"boundary_checks":["必须先求原函数的值域 y ≥ 2，并注明反函数的定义域为 x ≥ 2（漏写定义域即不完整）"],"quick_chips":["先求原函数值域 y ≥ 2","移项平方反解 x，再互换 x、y","务必标注反函数定义域 x ≥ 2"],"reference_solution":"原函数值域为 $[2, +\\infty)$；由 $y-2=\\sqrt{x-1}$ 得 $x=(y-2)^2+1$，互换得 $f^{-1}(x)=(x-2)^2+1\\ (x\\ge 2)$。"}',
    'preset'
  );

-- 4. L2 结构化易错习惯 / 误区卡片 + L3 浓缩学习画像槽位
CREATE TABLE learner_memory_facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kp_id INTEGER REFERENCES knowledge_points(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'misconception'
    CHECK (category IN ('misconception', 'habit', 'strength')),
  statement TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '[]',
  seen_count INTEGER NOT NULL DEFAULT 1,
  confidence TEXT NOT NULL DEFAULT 'observing'
    CHECK (confidence IN ('observing', 'recurring', 'pinned')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'resolved', 'dismissed')),
  origin TEXT NOT NULL DEFAULT 'ai' CHECK (origin IN ('ai', 'manual')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_memory_facts_user_status ON learner_memory_facts(user_id, status, kp_id);

CREATE TABLE learner_profile_synthesis (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  summary_text TEXT NOT NULL DEFAULT '',
  focus_points_json TEXT NOT NULL DEFAULT '[]',
  recent_wins_json TEXT NOT NULL DEFAULT '[]',
  last_consolidated_at TEXT,
  pending_l1_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. 轻量前置知识点依赖表（按沪教版必修第一册章节先后编排）
CREATE TABLE kp_prerequisites (
  kp_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  prereq_kp_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (kp_id, prereq_kp_id)
);

INSERT OR IGNORE INTO kp_prerequisites (kp_id, prereq_kp_id, note) VALUES
  (5,  12, '含参子集讨论前，需熟练借助数轴准确核对区间端点开闭'),
  (3,  4,  '研究二次方程根的分布前，建议先巩固韦达定理与判别式条件'),
  (14, 12, '解分式不等式挖去分母零点时，依赖数轴区间端点开闭表示'),
  (15, 3,  '含参二次不等式分类讨论建立在二次函数图像与根分布基础上'),
  (18, 9,  '对勾函数处理取等失败情形，需先掌握基本不等式取等检验'),
  (20, 19, '求复合函数单调区间前，铁律是先求定义域'),
  (29, 1,  '解对数不等式前需先熟练对数定义、真数 > 0 与运算法则'),
  (29, 19, '对数不等式必须同步列出真数大于 0 的定义域限制'),
  (30, 19, '求反函数必须先确定原函数值域以作为反函数的定义域'),
  (30, 20, '判断反函数存在性依赖函数在定义域上的严格单调性');
