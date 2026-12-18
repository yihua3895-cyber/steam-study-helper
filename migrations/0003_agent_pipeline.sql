PRAGMA defer_foreign_keys = true;

CREATE TABLE paper_imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'uploaded'
    CHECK (status IN ('uploaded','segmenting','awaiting_selection','done','failed')),
  page_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE paper_pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id INTEGER NOT NULL REFERENCES paper_imports(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_no INTEGER NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  normalized_r2_key TEXT,
  rotation INTEGER NOT NULL DEFAULT 0,
  width INTEGER,
  height INTEGER,
  content_type TEXT NOT NULL
);

CREATE TABLE paper_candidates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id INTEGER NOT NULL REFERENCES paper_imports(id) ON DELETE CASCADE,
  page_id INTEGER NOT NULL REFERENCES paper_pages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  bbox TEXT NOT NULL,
  crop_r2_key TEXT NOT NULL UNIQUE,
  suspected_wrong INTEGER NOT NULL DEFAULT 0,
  wrong_evidence TEXT NOT NULL DEFAULT '',
  continues_next INTEGER NOT NULL DEFAULT 0,
  mistake_id INTEGER REFERENCES mistakes(id) ON DELETE SET NULL
);
CREATE INDEX idx_candidates_paper ON paper_candidates(paper_id, page_id);

CREATE TABLE ai_jobs_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mistake_id INTEGER REFERENCES mistakes(id) ON DELETE CASCADE,
  paper_id INTEGER REFERENCES paper_imports(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'solve',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  stage TEXT NOT NULL DEFAULT '',
  progress INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  stage_log TEXT NOT NULL DEFAULT '[]',
  result TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  claimed_at TEXT,
  finished_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO ai_jobs_new (id, user_id, mistake_id, kind, status, result, error, claimed_at, finished_at, created_at, updated_at)
SELECT id, user_id, mistake_id, kind, status, result, error, claimed_at, finished_at, created_at, updated_at FROM ai_jobs;

DROP TABLE ai_jobs;
ALTER TABLE ai_jobs_new RENAME TO ai_jobs;

CREATE INDEX idx_ai_jobs_user_mistake ON ai_jobs(user_id, mistake_id, created_at);
CREATE INDEX idx_ai_jobs_pending ON ai_jobs(status, created_at);

ALTER TABLE mistakes ADD COLUMN pipeline_state TEXT NOT NULL DEFAULT 'manual'
  CHECK (pipeline_state IN ('manual','transcribing','needs_review','solving','ready','failed'));
ALTER TABLE mistakes ADD COLUMN ai_meta TEXT NOT NULL DEFAULT '{}';
ALTER TABLE mistakes ADD COLUMN paper_candidate_id INTEGER;
