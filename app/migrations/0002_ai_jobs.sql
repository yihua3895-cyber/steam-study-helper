CREATE TABLE ai_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mistake_id INTEGER NOT NULL REFERENCES mistakes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'explain',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  result TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  claimed_at TEXT,
  finished_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_ai_jobs_user_mistake ON ai_jobs(user_id, mistake_id, created_at);
CREATE INDEX idx_ai_jobs_pending ON ai_jobs(status, created_at);
