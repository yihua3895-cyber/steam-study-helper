-- 0007: 定向修复预置变式题干、教材正文和演示错题中多存的一层 LaTeX 反斜杠（B03）
-- 仅精确匹配旧文本，避免影响 JSON 字段及用户自定义编辑内容；textbook_entries_au 触发器会自动同步 FTS5 索引。

-- 1. 预置变式题干（105~117）
UPDATE practice_variants
SET stem = '已知集合 $A = \{x \mid m - 1 \le x \le 2m + 1\}$，$B = \{x \mid -2 \le x \le 5\}$，若 $A \subseteq B$，求实数 $m$ 的取值范围。'
WHERE id = 105
  AND stem = '已知集合 $A = \\{x \\mid m - 1 \\le x \\le 2m + 1\\}$，$B = \\{x \\mid -2 \\le x \\le 5\\}$，若 $A \\subseteq B$，求实数 $m$ 的取值范围。';

UPDATE practice_variants
SET stem = '已知 $A = \{x \mid a + 1 < x < 2a - 3\}$，$B = \{x \mid 1 \le x \le 7\}$，且 $A \subseteq B$。某同学只算了非空情况得到 $[0, 5]$，请帮他纠错并求完整范围。'
WHERE id = 106
  AND stem = '已知 $A = \\{x \\mid a + 1 < x < 2a - 3\\}$，$B = \\{x \\mid 1 \\le x \\le 7\\}$，且 $A \\subseteq B$。某同学只算了非空情况得到 $[0, 5]$，请帮他纠错并求完整范围。';

UPDATE practice_variants
SET stem = '解不等式 $\dfrac{x - 4}{x + 2} \le 0$。'
WHERE id = 107
  AND stem = '解不等式 $\\dfrac{x - 4}{x + 2} \\le 0$。';

UPDATE practice_variants
SET stem = '已知 $x > 0$，求 $y = x + \dfrac{9}{x} + 2$ 的最小值及取等条件。'
WHERE id = 108
  AND stem = '已知 $x > 0$，求 $y = x + \\dfrac{9}{x} + 2$ 的最小值及取等条件。';

UPDATE practice_variants
SET stem = '已知 $x \ge 4$，求函数 $f(x) = x + \dfrac{9}{x}$ 的最小值。'
WHERE id = 109
  AND stem = '已知 $x \\ge 4$，求函数 $f(x) = x + \\dfrac{9}{x}$ 的最小值。';

UPDATE practice_variants
SET stem = '已知方程 $x^2 - mx + m + 3 = 0$ 有两个不相等的实数根 $x_1, x_2$，且 $\dfrac{1}{x_1} + \dfrac{1}{x_2} = \dfrac{2}{5}$，求实数 $m$ 的值。'
WHERE id = 110
  AND stem = '已知方程 $x^2 - mx + m + 3 = 0$ 有两个不相等的实数根 $x_1, x_2$，且 $\\dfrac{1}{x_1} + \\dfrac{1}{x_2} = \\dfrac{2}{5}$，求实数 $m$ 的值。';

UPDATE practice_variants
SET stem = '设 $x \in \mathbb{R}$，则「$x > 2$」是「$x^2 > 4$」的什么条件？'
WHERE id = 111
  AND stem = '设 $x \\in \\mathbb{R}$，则「$x > 2$」是「$x^2 > 4$」的什么条件？';

UPDATE practice_variants
SET stem = '若不等式 $|x - 1| + |x + 3| \ge a$ 对一切实数 $x$ 恒成立，求实数 $a$ 的取值范围。'
WHERE id = 112
  AND stem = '若不等式 $|x - 1| + |x + 3| \\ge a$ 对一切实数 $x$ 恒成立，求实数 $a$ 的取值范围。';

UPDATE practice_variants
SET stem = '求函数 $f(x) = \dfrac{\sqrt{4 - x}}{\ln(x - 1)}$ 的定义域。'
WHERE id = 113
  AND stem = '求函数 $f(x) = \\dfrac{\\sqrt{4 - x}}{\\ln(x - 1)}$ 的定义域。';

UPDATE practice_variants
SET stem = '求函数 $y = \log_{\frac{1}{2}}(x^2 - 2x - 3)$ 的单调递增区间。'
WHERE id = 114
  AND stem = '求函数 $y = \\log_{\\frac{1}{2}}(x^2 - 2x - 3)$ 的单调递增区间。';

UPDATE practice_variants
SET stem = '比较 $a = 2^{0.3}$、$b = 0.3^2$、$c = \log_{0.3} 2$ 三个数的大小关系。'
WHERE id = 115
  AND stem = '比较 $a = 2^{0.3}$、$b = 0.3^2$、$c = \\log_{0.3} 2$ 三个数的大小关系。';

UPDATE practice_variants
SET stem = '解不等式 $\log_{\frac{1}{2}}(2x - 1) > \log_{\frac{1}{2}}(x + 2)$。'
WHERE id = 116
  AND stem = '解不等式 $\\log_{\\frac{1}{2}}(2x - 1) > \\log_{\\frac{1}{2}}(x + 2)$。';

UPDATE practice_variants
SET stem = '求函数 $f(x) = \sqrt{x - 1} + 2\ (x \ge 1)$ 的反函数 $f^{-1}(x)$。'
WHERE id = 117
  AND stem = '求函数 $f(x) = \\sqrt{x - 1} + 2\\ (x \\ge 1)$ 的反函数 $f^{-1}(x)$。';

-- 2. 沪教版预置教材正文（1~14）
UPDATE textbook_entries
SET content = '如果集合 $A$ 的每一个元素都是集合 $B$ 的元素，称 $A$ 是 $B$ 的子集，记作 $A \subseteq B$。规定：空集 $\varnothing$ 是任何集合的子集（$\varnothing \subseteq B$），是任何非空集合的真子集。处理含参区间 $A \subseteq B$ 时，必须先讨论 $A = \varnothing$ 的情形。'
WHERE id = 1
  AND content = '如果集合 $A$ 的每一个元素都是集合 $B$ 的元素，称 $A$ 是 $B$ 的子集，记作 $A \\subseteq B$。规定：空集 $\\varnothing$ 是任何集合的子集（$\\varnothing \\subseteq B$），是任何非空集合的真子集。处理含参区间 $A \\subseteq B$ 时，必须先讨论 $A = \\varnothing$ 的情形。';

UPDATE textbook_entries
SET content = '集合中的元素具有确定性、互异性和无序性。遇到含参集合（如 $\{1, a, a^2\}$）求参数值时，解出参数后必须回代检验任意两元素是否相等，违背互异性的解必须舍去。'
WHERE id = 2
  AND content = '集合中的元素具有确定性、互异性和无序性。遇到含参集合（如 $\\{1, a, a^2\\}$）求参数值时，解出参数后必须回代检验任意两元素是否相等，违背互异性的解必须舍去。';

UPDATE textbook_entries
SET content = '若命题 $\alpha \Rightarrow \beta$ 成立，称 $\alpha$ 是 $\beta$ 的充分条件，$\beta$ 是 $\alpha$ 的必要条件。判定时应双向分别检验：证成立需推理，证不成立只需举出一个满足前提却不满足结论的边界反例。'
WHERE id = 3
  AND content = '若命题 $\\alpha \\Rightarrow \\beta$ 成立，称 $\\alpha$ 是 $\\beta$ 的充分条件，$\\beta$ 是 $\\alpha$ 的必要条件。判定时应双向分别检验：证成立需推理，证不成立只需举出一个满足前提却不满足结论的边界反例。';

UPDATE textbook_entries
SET content = '一元二次方程 $ax^2+bx+c=0\ (a\neq 0)$ 当且仅当 $\Delta = b^2 - 4ac \ge 0$ 时有实根（$\Delta > 0$ 时有两个不相等实根），且两根满足 $x_1+x_2 = -\dfrac{b}{a},\ x_1x_2 = \dfrac{c}{a}$。凡涉及实根前提的参数题，用韦达定理求出参数后必须回代检验 $\Delta$ 的符号。'
WHERE id = 4
  AND content = '一元二次方程 $ax^2+bx+c=0\\ (a\\neq 0)$ 当且仅当 $\\Delta = b^2 - 4ac \\ge 0$ 时有实根（$\\Delta > 0$ 时有两个不相等实根），且两根满足 $x_1+x_2 = -\\dfrac{b}{a},\\ x_1x_2 = \\dfrac{c}{a}$。凡涉及实根前提的参数题，用韦达定理求出参数后必须回代检验 $\\Delta$ 的符号。';

UPDATE textbook_entries
SET content = '利用二次函数 $f(x)=ax^2+bx+c$ 图像判断两根与分界点 $t$ 的位置关系：当 $a > 0$（开口向上）时，两根分居 $t$ 两侧等价于 $f(t) < 0$（此时顶点必在 $x$ 轴下方，自动满足 $\Delta > 0$）；当 $a < 0$（开口向下）时，等价于 $f(t) > 0$。'
WHERE id = 5
  AND content = '利用二次函数 $f(x)=ax^2+bx+c$ 图像判断两根与分界点 $t$ 的位置关系：当 $a > 0$（开口向上）时，两根分居 $t$ 两侧等价于 $f(t) < 0$（此时顶点必在 $x$ 轴下方，自动满足 $\\Delta > 0$）；当 $a < 0$（开口向下）时，等价于 $f(t) > 0$。';

UPDATE textbook_entries
SET content = '未知分母符号时严禁两边同乘分母去分母。标准等价转化：$\dfrac{f(x)}{g(x)} > 0 \iff f(x)g(x) > 0$；$\dfrac{f(x)}{g(x)} \le 0 \iff f(x)g(x) \le 0$ 且 $g(x) \neq 0$。分母零点在数轴上永远画空心。'
WHERE id = 6
  AND content = '未知分母符号时严禁两边同乘分母去分母。标准等价转化：$\\dfrac{f(x)}{g(x)} > 0 \\iff f(x)g(x) > 0$；$\\dfrac{f(x)}{g(x)} \\le 0 \\iff f(x)g(x) \\le 0$ 且 $g(x) \\neq 0$。分母零点在数轴上永远画空心。';

UPDATE textbook_entries
SET content = '对任意实数 $a, b$，有 $|a| + |b| \ge |a \pm b|$。在数轴上，$|x - x_1| + |x - x_2|$ 表示点 $x$ 到 $x_1, x_2$ 的距离之和，其最小值为 $|x_1 - x_2|$，在 $x$ 介于 $x_1, x_2$ 之间（含端点）时取得。'
WHERE id = 7
  AND content = '对任意实数 $a, b$，有 $|a| + |b| \\ge |a \\pm b|$。在数轴上，$|x - x_1| + |x - x_2|$ 表示点 $x$ 到 $x_1, x_2$ 的距离之和，其最小值为 $|x_1 - x_2|$，在 $x$ 介于 $x_1, x_2$ 之间（含端点）时取得。';

UPDATE textbook_entries
SET content = '对任意正实数 $a, b$，有 $\dfrac{a+b}{2} \ge \sqrt{ab}$，当且仅当 $a = b$ 时等号成立。利用基本不等式求最值必须同时核验三条件：① 各项为正；② 积（或和）为定值；③ 等号成立的自变量取值必须在定义域内。'
WHERE id = 8
  AND content = '对任意正实数 $a, b$，有 $\\dfrac{a+b}{2} \\ge \\sqrt{ab}$，当且仅当 $a = b$ 时等号成立。利用基本不等式求最值必须同时核验三条件：① 各项为正；② 积（或和）为定值；③ 等号成立的自变量取值必须在定义域内。';

UPDATE textbook_entries
SET content = '对正实数 $a > 0$，规定 $a^{\frac{m}{n}} = \sqrt[n]{a^m}$，$a^{-\frac{m}{n}} = \dfrac{1}{\sqrt[n]{a^m}}$。化简根式与幂混合式时，优先统一化为分数指数幂，注意偶次根式 $\sqrt[2k]{x^{2k}} = |x|$ 的符号限制。'
WHERE id = 9
  AND content = '对正实数 $a > 0$，规定 $a^{\\frac{m}{n}} = \\sqrt[n]{a^m}$，$a^{-\\frac{m}{n}} = \\dfrac{1}{\\sqrt[n]{a^m}}$。化简根式与幂混合式时，优先统一化为分数指数幂，注意偶次根式 $\\sqrt[2k]{x^{2k}} = |x|$ 的符号限制。';

UPDATE textbook_entries
SET content = '当 $a>0, a\neq 1, M>0, N>0$ 时，有 $\log_a(MN)=\log_a M + \log_a N$、$\log_a M^k = k\log_a M$ 及换底公式 $\log_a b = \dfrac{\log_c b}{\log_c a}$。遇到不同底数对数连乘时，统一换底为常用对数 $\lg$ 即可前后约分。'
WHERE id = 10
  AND content = '当 $a>0, a\\neq 1, M>0, N>0$ 时，有 $\\log_a(MN)=\\log_a M + \\log_a N$、$\\log_a M^k = k\\log_a M$ 及换底公式 $\\log_a b = \\dfrac{\\log_c b}{\\log_c a}$。遇到不同底数对数连乘时，统一换底为常用对数 $\\lg$ 即可前后约分。';

UPDATE textbook_entries
SET content = '形如 $y = x^\alpha$（$\alpha$ 为常数，注意系数必须为 $1$）的函数称为幂函数。在第一象限内：$\alpha > 0$ 时单调递增且过 $(0,0),(1,1)$；$\alpha < 0$ 时单调递减且过 $(1,1)$。结合指数奇偶性可判断整体对称性。'
WHERE id = 11
  AND content = '形如 $y = x^\\alpha$（$\\alpha$ 为常数，注意系数必须为 $1$）的函数称为幂函数。在第一象限内：$\\alpha > 0$ 时单调递增且过 $(0,0),(1,1)$；$\\alpha < 0$ 时单调递减且过 $(1,1)$。结合指数奇偶性可判断整体对称性。';

UPDATE textbook_entries
SET content = '函数 $y = a^x\ (a>0, a\neq 1)$ 恒过定点 $(0,1)$；$a>1$ 时在 $\mathbb{R}$ 上严格递增，$0<a<1$ 时严格递减。比较不同底的指、对、幂数值大小时，常用中间值 $0$ 和 $1$（或 $a^b$ 搭桥）分区间比较。'
WHERE id = 12
  AND content = '函数 $y = a^x\\ (a>0, a\\neq 1)$ 恒过定点 $(0,1)$；$a>1$ 时在 $\\mathbb{R}$ 上严格递增，$0<a<1$ 时严格递减。比较不同底的指、对、幂数值大小时，常用中间值 $0$ 和 $1$（或 $a^b$ 搭桥）分区间比较。';

UPDATE textbook_entries
SET content = '函数 $y = \log_a x$ 的定义域为 $(0, +\infty)$，恒过定点 $(1,0)$。解 $\log_a f(x) > \log_a g(x)$ 时，除按 $a>1$ 或 $0<a<1$ 决定不等号方向外，必须同步列出真数条件 $f(x)>0$ 与 $g(x)>0$。'
WHERE id = 13
  AND content = '函数 $y = \\log_a x$ 的定义域为 $(0, +\\infty)$，恒过定点 $(1,0)$。解 $\\log_a f(x) > \\log_a g(x)$ 时，除按 $a>1$ 或 $0<a<1$ 决定不等号方向外，必须同步列出真数条件 $f(x)>0$ 与 $g(x)>0$。';

UPDATE textbook_entries
SET content = '求未明说定义域的函数解析式定义域，需同时满足：① 分式分母不为 $0$；② 偶次根式被开方数 $\ge 0$；③ 对数真数 $> 0$；④ 零次幂底数不为 $0$。复合函数 $f(g(x))$ 需保证内层值域落在外层定义域内。'
WHERE id = 14
  AND content = '求未明说定义域的函数解析式定义域，需同时满足：① 分式分母不为 $0$；② 偶次根式被开方数 $\\ge 0$；③ 对数真数 $> 0$；④ 零次幂底数不为 $0$。复合函数 $f(g(x))$ 需保证内层值域落在外层定义域内。';

-- 3. 演示错题（901~904）仅在字段仍与旧演示原文完全一致时修正
UPDATE mistakes
SET my_answer = '$a > 1$（只算了 $\Delta > 0$）'
WHERE id = 901 AND my_answer = '$a > 1$（只算了 $\\Delta > 0$）';

UPDATE mistakes
SET correction = '令 $f(x)=x^2-2ax+a+2$，开口向上且两根分居 $1$ 两侧等价于 $f(1) < 0$，即 $1 - 2a + a + 2 < 0 \Rightarrow a > 3$。'
WHERE id = 901 AND correction = '令 $f(x)=x^2-2ax+a+2$，开口向上且两根分居 $1$ 两侧等价于 $f(1) < 0$，即 $1 - 2a + a + 2 < 0 \\Rightarrow a > 3$。';

UPDATE mistakes
SET stem = '已知集合 $A = \{x \mid m-1 \le x \le 2m+1\}$，$B = \{x \mid -2 \le x \le 5\}$，若 $A \subseteq B$，求实数 $m$ 的取值范围。'
WHERE id = 902 AND stem = '已知集合 $A = \\{x \\mid m-1 \\le x \\le 2m+1\\}$，$B = \\{x \\mid -2 \\le x \\le 5\\}$，若 $A \\subseteq B$，求实数 $m$ 的取值范围。';

UPDATE mistakes
SET correct_answer = '$(-\infty, -2) \cup [-1, 2]$'
WHERE id = 902 AND correct_answer = '$(-\\infty, -2) \\cup [-1, 2]$';

UPDATE mistakes
SET error_note = '忘了讨论 $A = \varnothing$ 的情况，而且端点 $m = -2$ 没有单独验算'
WHERE id = 902 AND error_note = '忘了讨论 $A = \\varnothing$ 的情况，而且端点 $m = -2$ 没有单独验算';

UPDATE mistakes
SET correction = '分两类：① $A = \varnothing$ 时 $m-1 > 2m+1 \Rightarrow m < -2$；② $A \neq \varnothing$ 时 $-2 \le m-1 \le 2m+1 \le 5 \Rightarrow -1 \le m \le 2$。合并得 $(-\infty, -2) \cup [-1, 2]$。'
WHERE id = 902 AND correction = '分两类：① $A = \\varnothing$ 时 $m-1 > 2m+1 \\Rightarrow m < -2$；② $A \\neq \\varnothing$ 时 $-2 \\le m-1 \\le 2m+1 \\le 5 \\Rightarrow -1 \\le m \\le 2$。合并得 $(-\\infty, -2) \\cup [-1, 2]$。';

UPDATE mistakes
SET stem = '解分式不等式 $\dfrac{x - 3}{x + 1} \le 0$。'
WHERE id = 903 AND stem = '解分式不等式 $\\dfrac{x - 3}{x + 1} \\le 0$。';

UPDATE mistakes
SET error_note = '直接转化为 $(x-3)(x+1) \le 0$，忘记把分母为 $0$ 的 $x = -1$ 挖空'
WHERE id = 903 AND error_note = '直接转化为 $(x-3)(x+1) \\le 0$，忘记把分母为 $0$ 的 $x = -1$ 挖空';

UPDATE mistakes
SET correction = '等价于 $(x-3)(x+1) \le 0$ 且 $x + 1 \neq 0$，解集为 $(-1, 3]$。'
WHERE id = 903 AND correction = '等价于 $(x-3)(x+1) \\le 0$ 且 $x + 1 \\neq 0$，解集为 $(-1, 3]$。';

UPDATE mistakes
SET stem = '已知 $x \ge 4$，求函数 $f(x) = x + \dfrac{9}{x}$ 的最小值。'
WHERE id = 904 AND stem = '已知 $x \\ge 4$，求函数 $f(x) = x + \\dfrac{9}{x}$ 的最小值。';

UPDATE mistakes
SET correct_answer = '$\dfrac{25}{4}$'
WHERE id = 904 AND correct_answer = '$\\dfrac{25}{4}$';

UPDATE mistakes
SET error_note = '直接套用均值不等式 $2\sqrt{9}=6$，没检查取等点 $x=3$ 不在 $x \ge 4$ 内'
WHERE id = 904 AND error_note = '直接套用均值不等式 $2\\sqrt{9}=6$，没检查取等点 $x=3$ 不在 $x \\ge 4$ 内';

UPDATE mistakes
SET correction = '取等点 $x=3 \notin [4, +\infty)$，由对勾函数在 $[3,+\infty)$ 单调递增知 $f_{\min}=f(4)=\dfrac{25}{4}$。'
WHERE id = 904 AND correction = '取等点 $x=3 \\notin [4, +\\infty)$，由对勾函数在 $[3,+\\infty)$ 单调递增知 $f_{\\min}=f(4)=\\dfrac{25}{4}$。';
