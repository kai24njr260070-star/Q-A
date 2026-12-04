-- 自由記述・理由欄に対応するため answers テーブルを作り直す
CREATE TABLE answers_new (
  response_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  option_id TEXT,
  answer_text TEXT,
  reason_text TEXT,
  answered_at TEXT NOT NULL,
  PRIMARY KEY (response_id, question_id),
  FOREIGN KEY (response_id) REFERENCES responses(id) ON DELETE CASCADE
);

INSERT INTO answers_new (
  response_id,
  question_id,
  option_id,
  answer_text,
  reason_text,
  answered_at
)
SELECT
  response_id,
  question_id,
  option_id,
  NULL,
  NULL,
  answered_at
FROM answers;

DROP TABLE answers;

ALTER TABLE answers_new RENAME TO answers;

CREATE INDEX IF NOT EXISTS idx_answers_question
  ON answers (question_id, option_id);
