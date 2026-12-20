-- 0009: 保证每道试卷候选题至多对应一道错题，防止并发导入重复建题（B10）

-- 若旧库存在同一 paper_candidate_id 关联了多道错题的历史脏数据：
-- 保留 paper_candidates.mistake_id 指向的那一道（或最新/已编辑的一道），将其余重复错题解除 paper_candidate_id 关联而不删除用户数据。
UPDATE mistakes
SET paper_candidate_id = NULL
WHERE paper_candidate_id IS NOT NULL
  AND id NOT IN (
    SELECT COALESCE(
      (SELECT pc.mistake_id FROM paper_candidates pc WHERE pc.id = m.paper_candidate_id AND pc.mistake_id IS NOT NULL),
      MAX(m.id)
    )
    FROM mistakes m
    WHERE m.paper_candidate_id IS NOT NULL
    GROUP BY m.paper_candidate_id
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_mistakes_unique_candidate
  ON mistakes(paper_candidate_id)
  WHERE paper_candidate_id IS NOT NULL;
