-- 0011: 教师端、班级体系、多格式作业发布、学生受控查题、AI转人工留言箱与一键出卷

-- 1. 扩展 users 支持学生 / 教师双角色
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'student'
  CHECK (role IN ('student', 'teacher'));

-- 2. 班级与班级成员
CREATE TABLE classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  grade TEXT NOT NULL DEFAULT '高一',
  subject TEXT NOT NULL DEFAULT '数学',
  invite_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_classes_teacher ON classes(teacher_id, created_at);

CREATE TABLE class_members (
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (class_id, student_id)
);
CREATE INDEX idx_class_members_student ON class_members(student_id);

-- 3. 教师发布的作业与题目
CREATE TABLE assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  ai_mode TEXT NOT NULL DEFAULT 'guided'
    CHECK (ai_mode IN ('guided', 'open')),
  allow_full_solution INTEGER NOT NULL DEFAULT 1,
  source_format TEXT NOT NULL DEFAULT 'manual'
    CHECK (source_format IN ('manual', 'image', 'docx', 'pdf', 'text', 'exam')),
  source_filename TEXT NOT NULL DEFAULT '',
  source_paper_id INTEGER REFERENCES paper_imports(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'published'
    CHECK (status IN ('draft', 'published', 'closed')),
  due_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_assignments_class ON assignments(class_id, created_at);
CREATE INDEX idx_assignments_teacher ON assignments(teacher_id, created_at);

CREATE TABLE assignment_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  seq_no INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  stem TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  solution TEXT NOT NULL DEFAULT '',
  hint TEXT NOT NULL DEFAULT '',
  kp_id INTEGER REFERENCES knowledge_points(id) ON DELETE SET NULL,
  difficulty TEXT NOT NULL DEFAULT 'medium'
    CHECK (difficulty IN ('basic', 'medium', 'hard')),
  crop_r2_key TEXT,
  source_variant_id INTEGER REFERENCES practice_variants(id) ON DELETE SET NULL,
  intent_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_assignment_questions_assignment ON assignment_questions(assignment_id, seq_no);
CREATE INDEX idx_assignment_questions_kp ON assignment_questions(kp_id);

-- 4. 学生作业查题 / 求助日志与对话记录
CREATE TABLE assignment_help_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES assignment_questions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL
    CHECK (action_type IN ('hint', 'guided_chat', 'full_solution', 'mistake_saved')),
  channel TEXT NOT NULL DEFAULT 'direct'
    CHECK (channel IN ('direct', 'auto_match')),
  turn_count INTEGER NOT NULL DEFAULT 1,
  summary TEXT NOT NULL DEFAULT '',
  mistake_id INTEGER REFERENCES mistakes(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_help_logs_assignment ON assignment_help_logs(assignment_id, question_id, student_id);
CREATE INDEX idx_help_logs_student ON assignment_help_logs(student_id, created_at);

CREATE TABLE assignment_help_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  help_log_id INTEGER NOT NULL REFERENCES assignment_help_logs(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_help_messages_log ON assignment_help_messages(help_log_id, id);

-- 5. AI 班级共性卡点诊断缓存
CREATE TABLE assignment_ai_insights (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  question_id INTEGER REFERENCES assignment_questions(id) ON DELETE CASCADE,
  summary_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_ai_insights_assignment ON assignment_ai_insights(assignment_id, question_id);

-- 6. AI 没问明白 -> 教师后台答疑留言箱
CREATE TABLE teacher_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES assignment_questions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  help_log_id INTEGER REFERENCES assignment_help_logs(id) ON DELETE SET NULL,
  student_note TEXT NOT NULL DEFAULT '',
  is_anonymous INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'replied', 'class_review')),
  teacher_reply TEXT NOT NULL DEFAULT '',
  replied_at TEXT,
  student_read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_teacher_messages_teacher ON teacher_messages(teacher_id, status, created_at);
CREATE INDEX idx_teacher_messages_assignment ON teacher_messages(assignment_id, question_id);
CREATE INDEX idx_teacher_messages_student ON teacher_messages(student_id, created_at);

-- 7. 一键出卷记录
CREATE TABLE generated_exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
  source_assignment_id INTEGER REFERENCES assignments(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  questions_json TEXT NOT NULL DEFAULT '[]',
  published_assignment_id INTEGER REFERENCES assignments(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_generated_exams_teacher ON generated_exams(teacher_id, created_at);
