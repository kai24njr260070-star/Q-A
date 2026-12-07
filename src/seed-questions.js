/*
 * 初期質問データ。
 * 初回アクセス時に D1 の config テーブルが空なら、この内容が自動登録されます。
 * setup.sql / migrations の内容と揃えてください。
 */
export const DEFAULT_QUESTIONS = [
  {
    "id": "q_lawson_popular",
    "text": "ローソンのメニューは何が好き？",
    "answerType": "text",
    "active": true,
    "answerPlaceholder": "例：からあげクン（ローソンに行かない人は「行かない」と入力）",
    "options": [],
    "reason": {
      "enabled": true,
      "label": "好きな理由",
      "placeholder": "なぜ好きなのか教えてください（任意）",
      "required": false
    }
  },
  {
    "id": "q_nchu_memory",
    "text": "N中での一番の思い出は？",
    "answerType": "text",
    "active": true,
    "answerPlaceholder": "例：キャンフェス、フィールドワーク、街歩き",
    "options": [],
    "reason": {
      "enabled": true,
      "label": "理由・エピソード",
      "placeholder": "その思い出の理由やエピソード（任意）",
      "required": false
    }
  },
  {
    "id": "q_anime_drama",
    "text": "アニメ派？ドラマ派？",
    "answerType": "choice",
    "active": true,
    "options": [
      {
        "id": "o_anime",
        "label": "アニメ"
      },
      {
        "id": "o_drama",
        "label": "ドラマ"
      },
      {
        "id": "o_both_like",
        "label": "どちらも好き"
      },
      {
        "id": "o_neither",
        "label": "どちらも見ない"
      }
    ],
    "reason": {
      "enabled": true,
      "label": "選んだ理由",
      "placeholder": "選んだ理由（任意）",
      "required": false
    }
  },
  {
    "id": "q_ycp_want",
    "text": "YCP生徒が一番欲しいものは？",
    "answerType": "text",
    "active": true,
    "answerPlaceholder": "例：お金、時間、友情",
    "options": [],
    "reason": {
      "enabled": true,
      "label": "理由",
      "placeholder": "答えた理由（任意）",
      "required": false
    }
  },
  {
    "id": "q_pbl_choice",
    "text": "PBL派？選択学習派？",
    "answerType": "choice",
    "active": true,
    "options": [
      {
        "id": "o_pbl",
        "label": "PBL"
      },
      {
        "id": "o_choice_learning",
        "label": "選択学習"
      },
      {
        "id": "o_both_like_pbl",
        "label": "どちらも好き"
      },
      {
        "id": "o_both_bad_pbl",
        "label": "どちらも苦手"
      }
    ],
    "reason": {
      "enabled": true,
      "label": "選んだ理由",
      "placeholder": "選んだ理由（任意）",
      "required": false
    }
  },
  {
    "id": "q_morning_first",
    "text": "登校したらまず何やる？（コミルのカードタッチを除く）",
    "answerType": "text",
    "active": true,
    "answerPlaceholder": "例：友達と話す",
    "options": [],
    "reason": {
      "enabled": true,
      "label": "理由",
      "placeholder": "その理由（任意）",
      "required": false
    }
  }
];
