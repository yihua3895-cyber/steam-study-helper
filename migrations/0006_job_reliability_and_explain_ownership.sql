-- 0006: 讲解归属隔离（按用户保存变式讲解）、任务领取凭据与不可变请求参数、错题题干版本控制

-- 1. 按用户与变式分别保存个性化互动讲解，保持公共预置行只读（B01）
CREATE TABLE IF NOT EXISTS variant_user_explains (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id INTEGER NOT NULL REFERENCES practice_variants(id) ON DELETE CASCADE,
  explain_json TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, variant_id)
);
CREATE INDEX IF NOT EXISTS idx_variant_user_explains_variant ON variant_user_explains(variant_id);

-- 将旧库中已完成的 explain_variant 有效 JSON 迁移到各自用户的专属表
INSERT OR IGNORE INTO variant_user_explains (user_id, variant_id, explain_json, updated_at)
SELECT j.user_id, j.variant_id, j.result, COALESCE(j.finished_at, j.updated_at, datetime('now'))
FROM ai_jobs j
INNER JOIN (
  SELECT user_id, variant_id, MAX(id) AS max_id
  FROM ai_jobs
  WHERE kind = 'explain_variant'
    AND status = 'done'
    AND variant_id IS NOT NULL
    AND trim(result) != ''
    AND json_valid(result) = 1
  GROUP BY user_id, variant_id
) latest ON j.id = latest.max_id
WHERE EXISTS (SELECT 1 FROM practice_variants v WHERE v.id = j.variant_id);

-- 清理旧库中被用户个性化讲解覆写或损坏的公共预置变式（原无预置视频的公共行清空）
UPDATE practice_variants
SET explain_json = ''
WHERE user_id IS NULL
  AND trim(explain_json) != ''
  AND (
    id NOT IN (103, 104, 105, 107, 109, 114)
    OR json_valid(explain_json) = 0
    OR EXISTS (
      SELECT 1 FROM ai_jobs j
      WHERE j.kind = 'explain_variant' AND j.status = 'done' AND j.variant_id = practice_variants.id
    )
  );

-- 2. 后台任务增加领取凭据、不可变请求参数与输入版本（B07, B17, B05）
ALTER TABLE ai_jobs ADD COLUMN claim_token TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_jobs ADD COLUMN request_meta TEXT NOT NULL DEFAULT '{}';
ALTER TABLE ai_jobs ADD COLUMN stem_version INTEGER;

-- 将旧库中暂存于 stage_log 里的 generate_variant 请求参数对象迁移到 request_meta
UPDATE ai_jobs
SET request_meta = stage_log,
    stage_log = '[]'
WHERE kind = 'generate_variant'
  AND trim(stage_log) LIKE '{%'
  AND json_valid(stage_log) = 1;

-- 3. 错题增加题干版本号，用于修改题干后使旧答案/旧讲解过期并阻止过期回写（B05）
ALTER TABLE mistakes ADD COLUMN stem_version INTEGER NOT NULL DEFAULT 1;
