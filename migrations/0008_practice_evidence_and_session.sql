-- 0008: 变式练习持久化证据与会话状态（B08/B13/B14）、离线模拟隔离标记（B16）、清理预置快捷短语泄题（B15）

-- 1. 练习会话与持久化证据表：清空对话只重置展示，不抹除看过解析/受引导/已作答证据
CREATE TABLE IF NOT EXISTS practice_variant_states (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id INTEGER NOT NULL REFERENCES practice_variants(id) ON DELETE CASCADE,
  session_status TEXT NOT NULL DEFAULT 'active'
    CHECK (session_status IN ('active', 'passed', 'gave_up')),
  active_round_start_turn_id INTEGER NOT NULL DEFAULT 0,
  has_seen_solution INTEGER NOT NULL DEFAULT 0,
  has_received_guide INTEGER NOT NULL DEFAULT 0,
  has_completed_attempt INTEGER NOT NULL DEFAULT 0,
  last_attempt_id INTEGER REFERENCES practice_attempts(id) ON DELETE SET NULL,
  last_outcome_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, variant_id)
);
CREATE INDEX IF NOT EXISTS idx_practice_variant_states_user ON practice_variant_states(user_id, session_status);

-- 2. practice_attempts 增加离线模拟标记，隔离模拟作答与正式学习档案统计（B16）
ALTER TABLE practice_attempts ADD COLUMN is_mock INTEGER NOT NULL DEFAULT 0;

-- 3. 从旧库已有作答记录回填持久化证据状态，确保升级后既有历史不丢失
INSERT OR IGNORE INTO practice_variant_states (
  user_id, variant_id, session_status, active_round_start_turn_id,
  has_seen_solution, has_received_guide, has_completed_attempt, last_attempt_id, updated_at
)
SELECT
  a.user_id,
  a.variant_id,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM practice_dialog_turns t
      WHERE t.user_id = a.user_id AND t.variant_id = a.variant_id AND t.role = 'assistant' AND t.verdict = 'pass'
    ) THEN 'passed'
    ELSE 'active'
  END,
  0,
  1,
  CASE WHEN MAX(a.used_hints) > 0 THEN 1 ELSE 0 END,
  1,
  MAX(a.id),
  COALESCE(MAX(a.created_at), datetime('now'))
FROM practice_attempts a
GROUP BY a.user_id, a.variant_id;

-- 4. 修正预置变式 101~117 的 quick_chips，改为方法提示短语，避免首屏直接泄露最终数值、区间或结论（B15）
UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["用换底公式统一成同底对数","分子分母交叉约去中间项","化简为单一对数后求值"]'))
WHERE id = 101 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["用换底公式消去中间底数","合并成单一对数等式","指对互化求真数并验域"]'))
WHERE id = 102 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["构造二次函数并判开口方向","转化为分界点函数值符号条件","说明开口与判别式的关系"]'))
WHERE id = 103 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["先判断二次项系数与开口方向","写出分界点函数值符号条件","代入化简后讨论参数范围"]'))
WHERE id = 104 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["分空集与非空两类讨论","写闭区间空集的端点条件","写非空子集的端点包含条件","两类取并集并核对端点开闭"]'))
WHERE id = 105 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["检查是否漏掉空集分支","区分开区间空集是否含等号","合并空集与非空分支并验端点"]'))
WHERE id = 106 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["商转积做等价变形","单独列出分母不为 0","核对分子实心与分母空心"]'))
WHERE id = 107 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["核验一正、二定、三相等","配凑定积后别忘常数项","检查取等点是否在定义域内"]'))
WHERE id = 108 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["先检验基本不等式取等点","取等失败改用对勾函数单调性","按单调性确定区间端点最值"]'))
WHERE id = 109 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["通分后代入韦达定理求参","回代判别式检验两不等实根","根据判别式符号决定取舍"]'))
WHERE id = 110 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["分充分与必要双向检验","先验证正向推出是否成立","反向尝试举边界或负数反例"]'))
WHERE id = 111 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["恒成立转化为求左侧最小值","用数轴距离和或三角不等式","核对不等号是否可取等"]'))
WHERE id = 112 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["列偶次根式非负条件","列对数真数大于 0 条件","列分母不为 0 条件并取交集"]'))
WHERE id = 113 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["第一步先求真数 > 0 定义域","由底数范围用同增异减判内层","内层单调区间与定义域取交集"]'))
WHERE id = 114 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["选取中间值 0 和 1 搭桥","用指对函数单调性定各数范围","按所在区间排序比较大小"]'))
WHERE id = 115 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["先由底数单调性判断去对数变号","同步列出各真数大于 0 条件","全部不等式取交集得解集"]'))
WHERE id = 116 AND json_valid(rubric_json) = 1;

UPDATE practice_variants
SET rubric_json = json_set(rubric_json, '$.quick_chips', json('["先求原函数值域","反解自变量并互换 x 与 y","务必注明反函数的定义域"]'))
WHERE id = 117 AND json_valid(rubric_json) = 1;
