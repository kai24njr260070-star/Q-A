-- N RADIO 2026 アンケート: D1 初期化用 SQL
-- Cloudflare ダッシュボードの D1 → Console にこのファイル全体を貼り付けて実行してください。
-- 何度実行しても安全です（既存の回答データは消えません）。

CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  question_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS answers (
  response_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  option_id TEXT,
  answer_text TEXT,
  reason_text TEXT,
  answered_at TEXT NOT NULL,
  PRIMARY KEY (response_id, question_id),
  FOREIGN KEY (response_id) REFERENCES responses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_answers_question
  ON answers (question_id, option_id);

CREATE INDEX IF NOT EXISTS idx_responses_completed
  ON responses (completed_at);

-- 初期質問（すでに質問設定がある場合は上書きしない）
INSERT INTO config (key, value, updated_at)
SELECT
  'questions',
  '[{"id":"q_lawson_popular","text":"ローソンのメニューは何が好き？","answerType":"text","active":true,"answerPlaceholder":"例：からあげクン","options":[],"reason":{"enabled":true,"label":"好きな理由","placeholder":"なぜ好きなのか教えてください（任意）","required":false}},{"id":"q_nchu_memory","text":"N中での一番の思い出は？","answerType":"text","active":true,"answerPlaceholder":"例：体育祭のリレー","options":[],"reason":{"enabled":true,"label":"理由・エピソード","placeholder":"その思い出の理由やエピソード（任意）","required":false}},{"id":"q_anime_drama","text":"アニメ派？ドラマ派？","answerType":"choice","active":true,"options":[{"id":"o_anime","label":"アニメ"},{"id":"o_drama","label":"ドラマ"},{"id":"o_both_like","label":"どちらも好き"},{"id":"o_neither","label":"どちらも見ない"}],"reason":{"enabled":true,"label":"選んだ理由","placeholder":"選んだ理由（任意）","required":false}},{"id":"q_ycp_want","text":"YCP生徒が一番欲しいものは？","answerType":"choice","active":false,"options":[],"reason":{"enabled":true,"label":"選んだ理由","placeholder":"選んだ理由（任意）","required":false}},{"id":"q_pbl_choice","text":"PBL派？選択学習派？","answerType":"choice","active":true,"options":[{"id":"o_pbl","label":"PBL"},{"id":"o_choice_learning","label":"選択学習"},{"id":"o_both_like_pbl","label":"どちらも好き"},{"id":"o_both_bad_pbl","label":"どちらも苦手"}],"reason":{"enabled":true,"label":"選んだ理由","placeholder":"選んだ理由（任意）","required":false}},{"id":"q_morning_first","text":"登校したらまず何やる？（コミルのカードタッチを除く）","answerType":"text","active":true,"answerPlaceholder":"例：友達と話す","options":[],"reason":{"enabled":true,"label":"理由","placeholder":"その理由（任意）","required":false}}]',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE NOT EXISTS (
  SELECT 1 FROM config WHERE key = 'questions'
);

-- NGワード（自由記述・理由欄に含まれていたら保存を拒否する単語）
INSERT INTO config (key, value, updated_at)
SELECT
  'ng_words',
  '["死ね","しね","殺す","ころす","殺害","レイプ","セックス","ちんこ","まんこ","うんこ","うんち","クソ"]',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE NOT EXISTS (
  SELECT 1 FROM config WHERE key = 'ng_words'
);
