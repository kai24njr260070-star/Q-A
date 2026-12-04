-- Q1の質問文と理由欄のヒントを「好き」ベースに更新する
UPDATE config
SET value = replace(
    replace(
      value,
      'ローソンのメニューは何が人気？',
      'ローソンのメニューは何が好き？'
    ),
    'なぜ人気だと思いますか？（任意）',
    'なぜ好きなのか教えてください（任意）'
  ),
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE key = 'questions';
