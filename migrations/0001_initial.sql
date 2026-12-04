-- アンケートの設定（質問・選択肢）をJSONで保存するテーブル
CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 回答セッション（1人分の回答）
CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  question_count INTEGER NOT NULL DEFAULT 0
);

-- 質問ごとの回答
CREATE TABLE IF NOT EXISTS answers (
  response_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  option_id TEXT NOT NULL,
  answered_at TEXT NOT NULL,
  PRIMARY KEY (response_id, question_id),
  FOREIGN KEY (response_id) REFERENCES responses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_answers_question
  ON answers (question_id, option_id);

CREATE INDEX IF NOT EXISTS idx_responses_completed
  ON responses (completed_at);
