# N RADIO 2026 アンケート

N RADIO 2026 のアンケートサイトです。回答者はスタート画面から1問ずつ回答し、管理者は `/admin` で質問ごとの集計結果を確認できます。

Cloudflare Workers + D1 + Workers Static Assets で動く構成です。回答は D1 に保存されるため、ページ再読み込みや Worker の再起動後も残り、複数人の回答をまとめて集計できます。

## 主な機能

### 回答者側

- N RADIO ロゴを使ったローディングアニメーション
- スタート画面からアンケートを開始
- 質問を1問ずつ表示
- 単一選択・自由記述の両方に対応
- 質問ごとに任意または必須の「理由」欄を設定可能
- 前の質問に戻って回答を修正可能
- 回答は1問ごとにサーバーへ保存
- ページを再読み込みしても、途中から再開できる
- 回答完了後に完了画面を表示
- スマートフォン対応

### 管理画面（`/admin`）

- 管理者パスワードによるログイン認証
- 質問ごとの回答数・選択肢ごとの得票数・回答割合（％）を表示
- 最も回答数が多い選択肢を「最多」バッジとハイライトで強調
- **自由記述の回答を、似ている回答ごとにまとめてグラフ表示**
  - 全角/半角、大文字/小文字、ひらがな/カタカナ、記号・空白の違いを同じ回答として集計
  - 例：「からあげクン」「からあげくん」「からあげクン！」を1つのグループに集約
  - グループごとの件数・割合・最多グループを表示
- 自由記述の回答全文と、その理由を一覧表示
- 選択式質問の「選んだ理由」を折りたたみ一覧で表示
- 質問ごとの集計結果を一覧表示
- 質問の追加・編集・削除・並び替え
- 質問の公開/下書き切り替え
- 30秒ごとの自動更新（手動更新も可能）

## 初期質問

`migrations/0003_seed_questions.sql` で以下の質問を初期登録します。

| # | 質問 | 回答形式 | 理由欄 |
| --- | --- | --- | --- |
| 1 | ローソンのメニューは何が好き？ | 自由記述 | 好きな理由（任意） |
| 2 | N中での一番の思い出は？ | 自由記述 | 理由・エピソード（任意） |
| 3 | アニメ派？ドラマ派？ | 単一選択 | 選んだ理由（任意） |
| 4 | YCP生徒が一番欲しいものは？ | 自由記述 | 理由（任意） |
| 5 | PBL派？選択学習派？ | 単一選択 | 選んだ理由（任意） |
| 6 | 登校したらまず何やる？（コミルのカードタッチを除く） | 自由記述 | 理由（任意） |

質問4は選択肢が未定のため、**自由記述**として登録しています。単一選択にしたい場合は、管理画面の「質問の追加・編集」で回答形式を「単一選択」に変え、選択肢を2つ以上追加して保存してください。

## 技術構成

- **Cloudflare Workers** … アプリケーション本体
- **Hono** … 軽量な Web フレームワーク
- **Cloudflare D1** … 回答データの保存（SQLite ベース）
- **Cloudflare Workers Static Assets** … HTML / CSS / JavaScript / 画像の配信
- フロントエンドはビルド不要のバニラ JavaScript

## ディレクトリ構成

```text
.
├── migrations/
│   ├── 0001_initial.sql              # config / responses / answers
│   ├── 0002_structured_answers.sql   # 自由記述・理由欄に対応
│   ├── 0003_seed_questions.sql       # 初期質問6問
│   └── 0004_update_q1_text.sql       # Q1の文言更新
├── public/
│   ├── index.html                    # 回答者向け画面
│   ├── login.html                    # 管理画面ログイン
│   ├── admin.html                    # 管理画面（Workerで認証後に配信）
│   ├── robots.txt
│   ├── _headers                      # セキュリティ・キャッシュヘッダー
│   ├── _routes.json                  # Pages で Functions を通すパス
│   └── assets/
│       ├── app.js                    # 回答フロー
│       ├── admin.js                  # 集計・質問編集
│       ├── login.js
│       ├── styles.css
│       ├── n-radio-logo.png          # ロゴ（2000px）
│       ├── n-radio-logo-512.png
│       ├── n-radio-logo-192.png
│       └── n-radio-logo-64.png
├── functions-src/
│   └── pages-entry.js                # Pages Functions のソース
├── functions/
│   └── [[path]].js                   # 依存込みの生成物（コミット対象）
├── src/
│   └── worker.js                     # API・認証・画面配信
├── scripts/
│   └── build-pages-function.mjs      # Pages 用バンドルスクリプト
├── migrations/                       # Wrangler 用マイグレーション
├── setup.sql                         # D1 ダッシュボード用の初期化SQL
├── wrangler.toml                     # Cloudflare Pages 設定
├── wrangler.workers.jsonc            # Cloudflare Workers 設定
├── .dev.vars.example                 # ローカル用シークレットのサンプル
└── package.json
```

## ローカルで動かす

### 1. 依存関係をインストール

```bash
npm install
```

### 2. ローカル用のシークレットを設定

```bash
cp .dev.vars.example .dev.vars
```

`.dev.vars` を開き、以下を設定します。

```dotenv
ADMIN_PASSWORD=好きな管理者パスワード
SESSION_SECRET=十分に長いランダム文字列
```

`SESSION_SECRET` は次のコマンドで生成できます。

```bash
openssl rand -hex 32
```

### 3. ローカル D1 を初期化

```bash
npm run db:migrate:local
```

### 4. 開発サーバーを起動

```bash
npm run dev
```

- 回答者向け: <http://localhost:8787>
- 管理画面: <http://localhost:8787/admin>
- ログインパスワード: `.dev.vars` の `ADMIN_PASSWORD`

### コードチェック

```bash
npm run check
```

## Cloudflare へデプロイ

> **`*.pages.dev` で公開していて「ページが見つかりません（404）」になる場合**
> `wrangler.toml` の `pages_build_output_dir = "public"` が配信元を指定しています。
> それでも 404 になる場合は、Pages の **Build output directory を `public`** に設定してください。
> `functions/[[path]].js` は依存込みでコミット済みなので、Build command が空でも Functions はビルドできます。
> 詳しい手順は [Cloudflare Pages（Git 連携）で公開する](#cloudflare-pagesgit-連携で公開する) を参照してください。

Cloudflare のアカウントと Node.js 20 以上が必要です。

### 1. Cloudflare にログイン

```bash
npx wrangler login
```

ブラウザが開くので、Cloudflare アカウントで認証します。

### 2. D1 データベースを作成

```bash
npx wrangler d1 create q-a
```

表示された `database_id` を `wrangler.workers.jsonc` の次の部分に貼り付けます。

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "q-a",
    "database_id": "ここに database_id を貼り付け",
    "migrations_dir": "migrations"
  }
]
```

> すでに `q-a` という名前の D1 がある場合は、`npx wrangler d1 list` で確認できます。

### 3. 本番 D1 にマイグレーションを適用

```bash
npm run db:migrate:remote
```

### 4. 管理者パスワードとセッション秘密鍵を登録

```bash
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET
```

- `ADMIN_PASSWORD` … 管理画面のログインパスワード（推測されにくいもの）
- `SESSION_SECRET` … ログイン Cookie の署名用。`openssl rand -hex 32` などで生成した長いランダム文字列

### 5. デプロイ

```bash
npm run deploy
```

成功すると、次のような公開 URL が表示されます。

```text
https://q-a.<your-subdomain>.workers.dev
```

- 回答者向け: `https://q-a.<your-subdomain>.workers.dev`
- 管理画面: `https://q-a.<your-subdomain>.workers.dev/admin`

### 6.（任意）独自ドメイン

Cloudflare ダッシュボードの Workers & Pages → `q-a` → Settings → Domains & Routes から、独自ドメインを追加できます。

## Cloudflare Pages（Git 連携）で公開する

Cloudflare のダッシュボードで **Pages → Git に接続** からこのリポジトリを選んだ場合の手順です。
`functions/[[path]].js` が API と管理画面を担当し、`public/` が静的ファイルとして配信されます。

### 1. ビルド設定を直す（404 の原因）

このリポジトリには **`wrangler.toml`** があり、`pages_build_output_dir = "public"` を宣言しています。
Pages はこれを見て `public/` を配信元にするため、通常はダッシュボード側の設定変更は不要です。

Pages プロジェクト → **Settings → Build & deployments** が次のようになっているか確認してください。

| 項目 | 値 |
| --- | --- |
| Framework preset | `None` |
| Build command | 空欄でOK |
| Build output directory | **`public`** |
| Production branch | `main` |

- **Build command は空欄で構いません。** `functions/[[path]].js` は依存関係（`hono`）を
  同梱した単体ファイルとしてコミットされているため、`npm install` が走らなくても Functions のビルドが通ります。
- 「Build output directory」が空、または `dist` などになっていると、`public/index.html` が配信されず
  `https://<project>.pages.dev/` が 404 になります。

> Functions のソースを変更したときは `npm run build:pages` を実行して
> `functions/[[path]].js` を再生成し、コミットしてください（`functions-src/pages-entry.js` が原本です）。

### 2. D1 データベースを作る

1. ダッシュボード → **Storage & Databases → D1 → Create database**
2. 名前を `q-a` にして作成

テーブル作成と初期質問 6 問の登録は、**初回アクセス時にアプリが自動で行います**。
`setup.sql` を Console で実行する必要はありません（手動で流しても安全です）。

> 自動初期化は初回リクエスト時に行われます。反映されない場合は
> `https://<project>.pages.dev/api/health` を開くと、D1 の状態を確認できます。

### 3. Pages に D1 をバインドする

Pages プロジェクト → **Settings → Bindings → Add → D1 database**:

| 項目 | 値 |
| --- | --- |
| Variable name | **`DB`** |
| D1 database | 手順 2 で作った `q-a` |

> バインディング名は必ず `DB` にしてください。別名だと
> `D1 バインディングがありません` になります。

### 4. 管理画面のパスワードを設定する

Pages プロジェクト → **Settings → Variables and Secrets → Add**:

| 名前 | 値 |
| --- | --- |
| `ADMIN_PASSWORD` | 管理画面のログインパスワード（Secret を選択） |
| `SESSION_SECRET` | `openssl rand -hex 32` で生成した長い文字列（Secret を選択） |

Production（と必要なら Preview）の両方に設定してください。

### 5. 再デプロイ

**Deployments → Retry deployment**（または新しいコミットを push）すると反映されます。

- 回答者向け: `https://<project>.pages.dev/`
- 管理画面: `https://<project>.pages.dev/admin`

> `wrangler.workers.jsonc` の `database_id` は `wrangler deploy`（Workers）用です。
> Pages では使いません。Pages の D1 はダッシュボードの Bindings で設定します。

### Pages をローカルで確認する

```bash
# .dev.vars に ADMIN_PASSWORD / SESSION_SECRET を用意しておく
npm run pages:dev
```

初回はローカルの D1 が空ですが、初回アクセス時にテーブルと初期質問が自動で作成されます。
`/api/health` が `{"ok":true,...}` を返せば準備完了です。

## 質問を追加・編集する

1. `/admin` にログイン
2. 「質問の追加・編集」タブを開く
3. 「質問を追加」を押す
4. 質問文・回答形式・選択肢・理由欄を設定
5. 「保存する」を押す

保存するとすぐに公開サイトへ反映されます。質問は登録順に表示されます。

### 回答形式

- **単一選択** … 選択肢から1つ選ぶ形式。公開中は選択肢が2つ以上必要です。
- **自由記述** … テキスト入力形式。回答欄のヒントを設定できます。

### 理由欄

質問ごとに理由欄の表示/非表示、見出し、入力ヒント、必須/任意を設定できます。

### 公開・下書き

「公開する」をオフにすると、回答者には表示されない下書きとして保存できます。選択肢が未定の質問は、下書きのまま保存してあとから編集できます。

### 質問データの形式

質問は D1 の `config` テーブルに JSON として保存されます。管理画面を使わずに直接編集することも可能です。

```json
[
  {
    "id": "q_lawson_popular",
    "text": "ローソンのメニューは何が好き？",
    "answerType": "text",
    "active": true,
    "answerPlaceholder": "例：からあげクン",
    "options": [],
    "reason": {
      "enabled": true,
      "label": "好きな理由",
      "placeholder": "なぜ好きなのか教えてください（任意）",
      "required": false
    }
  },
  {
    "id": "q_anime_drama",
    "text": "アニメ派？ドラマ派？",
    "answerType": "choice",
    "active": true,
    "options": [
      { "id": "o_anime", "label": "アニメ" },
      { "id": "o_drama", "label": "ドラマ" }
    ],
    "reason": {
      "enabled": true,
      "label": "選んだ理由",
      "required": false
    }
  }
]
```

- `id` は質問・選択肢ごとに一意です。新規作成時は自動採番されます。
- 回答は `question_id` / `option_id` と紐づくため、質問文や選択肢の**文言**を変更しても回答は引き継がれます。
- 質問を削除すると、その質問は集計対象から外れます（回答行自体は DB に残ります）。

## 自由記述のグラフ集計について

自由記述の回答は、サーバー側で比較用のキーに変換してグループ化しています。

- Unicode NFKC 正規化（全角/半角の統一）
- 小文字化
- カタカナ → ひらがなに統一
- 空白・記号・句読点の除去

同じキーになった回答は1つのグループとして集計し、グループ内で最も多く使われた表記をラベルとして表示します。グループ内に複数の表記がある場合は「○種の表記」と表示されます。

完全に意味が同じでも、漢字とかなのように文字種が大きく異なる回答は別グループになります。必要に応じて管理画面の回答一覧で内容を確認してください。

## データモデル

| テーブル | 用途 |
| --- | --- |
| `config` | 質問・選択肢・理由欄などの JSON 設定 |
| `responses` | 1回の回答セッション（開始日時・完了日時・質問数） |
| `answers` | 回答セッションごとの回答（選択肢IDまたは自由記述、理由） |

`answers` の主なカラム:

| カラム | 用途 |
| --- | --- |
| `response_id` | 回答セッションID |
| `question_id` | 質問ID |
| `option_id` | 単一選択の選択肢ID（自由記述では NULL） |
| `answer_text` | 自由記述の回答（単一選択では NULL） |
| `reason_text` | 理由欄の回答（任意） |
| `answered_at` | 回答日時 |

集計時の考え方:

- **完了した回答** … 最後まで回答して完了処理がされたセッション数
- **開始した回答** … スタートボタンから開始したセッション数（途中離脱を含む）
- **総回答数** … 保存された回答行の合計
- 選択式の割合は、その質問への回答数に対する選択肢の得票数の割合
- 自由記述の割合は、その質問への回答数に対するグループの件数の割合

途中離脱した回答も、回答済みの質問には集計されます。

## API

| メソッド | パス | 説明 |
| --- | --- | --- |
| `GET` | `/api/questions` | 公開中の質問一覧 |
| `POST` | `/api/sessions` | 回答セッションを開始 |
| `GET` | `/api/sessions/:id` | 回答状況を取得（再開用） |
| `POST` | `/api/sessions/:id/answers` | 1問分の回答を保存 |
| `POST` | `/api/sessions/:id/complete` | 回答を完了 |
| `POST` | `/api/admin/login` | 管理画面ログイン |
| `POST` | `/api/admin/logout` | ログアウト |
| `GET` | `/api/admin/stats` | 集計結果（自由記述グループを含む） |
| `GET` | `/api/admin/questions` | 質問設定の取得 |
| `PUT` | `/api/admin/questions` | 質問設定の保存 |

管理 API はすべてログイン Cookie が必要です。

### 回答保存のリクエスト例

単一選択:

```json
{
  "questionId": "q_anime_drama",
  "optionId": "o_anime",
  "reasonText": "アニメが好きだから"
}
```

自由記述:

```json
{
  "questionId": "q_lawson_popular",
  "answerText": "からあげクン",
  "reasonText": "みんな好きだから"
}
```

## セキュリティ

- 管理画面はパスワード認証 + 署名付き HttpOnly Cookie
- Cookie は `SameSite=Strict`、HTTPS では `Secure`
- セッション有効期限は12時間
- ログイン失敗は同一 IP につき10分間に5回まで（Workers インスタンス内の簡易制限）
- 管理 API の更新リクエストは `Origin` を検証（CSRF 対策）
- 入力値のサーバーサイド検証
- IP アドレスは保存しません
- CSP・`X-Frame-Options` などのセキュリティヘッダーを設定

より強固な運用が必要な場合は、Cloudflare Access を `/admin*` に追加して、Cloudflare 側でも認証することをおすすめします。

## バックアップ

D1 の内容を SQL ファイルとして書き出せます。

```bash
npx wrangler d1 export q-a --remote --output backup.sql
```

## メモ

- 質問4（YCP生徒が一番欲しいものは？）は自由記述で公開しています。選択肢が決まったら管理画面で単一選択に変更できます。
- 回答者の重複排除は行っていません。同一ブラウザから複数回回答すると、その分だけ集計されます。
- 質問をすべて削除すると、公開サイトのスタートボタンは「ただいま準備中」になり回答できなくなります。
- 自由記述のグループ化は表記ゆれをまとめる簡易的なものです。意味の近い回答を完全に自動分類するものではありません。
