import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { DEFAULT_QUESTIONS } from "./seed-questions.js";

const app = new Hono();

const QUESTIONS_KEY = "questions";
const NG_WORDS_KEY = "ng_words";
const MAX_NG_WORDS = 100;
const MAX_NG_WORD_LENGTH = 30;

/*
 * 初期状態のNGワード。管理画面の「NGワード」タブから自由に編集できます。
 */
const DEFAULT_NG_WORDS = [
  "死ね",
  "しね",
  "殺す",
  "ころす",
  "殺害",
  "レイプ",
  "セックス",
  "ちんこ",
  "まんこ",
  "うんこ",
  "うんち",
  "クソ",
];
const SESSION_COOKIE = "qa_admin";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12時間
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const MAX_QUESTIONS = 100;
const MAX_OPTIONS = 20;
const MAX_ANSWER_LENGTH = 1000;
const MAX_REASON_LENGTH = 1000;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};

/* ------------------------------------------------------------------ */
/* 共通ヘルパー                                                        */
/* ------------------------------------------------------------------ */

class ValidationError extends Error {}

function jsonError(c, status, message) {
  return c.json({ error: message }, status);
}

async function readJson(c) {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

function nowIso() {
  return new Date().toISOString();
}

function newId(prefix) {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function isValidId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

function cleanText(value, maxLength, fieldName) {
  if (typeof value !== "string") {
    throw new ValidationError(`${fieldName}を入力してください。`);
  }
  const text = value.trim();
  if (!text) {
    throw new ValidationError(`${fieldName}を入力してください。`);
  }
  if (text.length > maxLength) {
    throw new ValidationError(`${fieldName}は${maxLength}文字以内で入力してください。`);
  }
  return text;
}

/**
 * 自由記述の表記ゆれ（全角/半角・大文字/小文字・ひらがな/カタカナ・記号）を
 * まとめて集計するための比較用キーを作る。
 */
function normalizeAnswerKey(value) {
  const original = String(value ?? "").trim();
  const normalized = original
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0x60),
    )
    .replace(/[\s\u3000]+/g, "")
    .replace(
      /[、。，．,.!！?？「」『』（）()【】\[\]{}〈〉《》・･:：;；'"“”‘’\-ー~〜…]/g,
      "",
    );
  return normalized || original.toLowerCase();
}

/**
 * 自由記述の回答を似ているもの同士でまとめ、グラフ表示用の集計を作る。
 */
function buildTextGroups(entries, answerCount) {
  const groups = new Map();

  for (const entry of entries) {
    const rawText = String(entry.answer_text ?? "").trim();
    if (!rawText) continue;

    const key = normalizeAnswerKey(rawText);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        count: 0,
        labels: new Map(),
      });
    }

    const group = groups.get(key);
    group.count += 1;
    group.labels.set(rawText, (group.labels.get(rawText) ?? 0) + 1);
  }

  const list = [...groups.values()].map((group) => {
    let label = "";
    let labelCount = 0;
    for (const [text, count] of group.labels) {
      if (count > labelCount) {
        label = text;
        labelCount = count;
      }
    }

    return {
      key: group.key,
      label,
      count: group.count,
      variantCount: group.labels.size,
    };
  });

  list.sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label, "ja"),
  );

  const topCount = list[0]?.count ?? 0;
  return list.map((group) => ({
    ...group,
    percent:
      answerCount > 0
        ? Math.round((group.count / answerCount) * 1000) / 10
        : 0,
    isTop: topCount > 0 && group.count === topCount,
  }));
}

/**
 * 管理画面から送られてきた質問データを検証し、保存用に正規化する。
 * 新規の質問・選択肢はIDを自動採番する。
 */
function normalizeQuestions(input) {
  if (!Array.isArray(input)) {
    throw new ValidationError("質問データの形式が正しくありません。");
  }
  if (input.length > MAX_QUESTIONS) {
    throw new ValidationError(`質問は${MAX_QUESTIONS}件まで登録できます。`);
  }

  const questionIds = new Set();

  return input.map((rawQuestion, questionIndex) => {
    if (!rawQuestion || typeof rawQuestion !== "object") {
      throw new ValidationError(`質問${questionIndex + 1}の形式が正しくありません。`);
    }

    let id;
    if (rawQuestion.id === undefined || rawQuestion.id === null || rawQuestion.id === "") {
      id = newId("q");
    } else if (isValidId(rawQuestion.id)) {
      id = rawQuestion.id;
    } else {
      throw new ValidationError(`質問${questionIndex + 1}のIDが不正です。`);
    }
    if (questionIds.has(id)) {
      throw new ValidationError("質問IDが重複しています。");
    }
    questionIds.add(id);

    const text = cleanText(
      rawQuestion.text,
      500,
      `質問${questionIndex + 1}の質問文`,
    );

    let description;
    if (
      rawQuestion.description !== undefined &&
      rawQuestion.description !== null &&
      String(rawQuestion.description).trim() !== ""
    ) {
      description = String(rawQuestion.description).trim();
      if (description.length > 1000) {
        throw new ValidationError(
          `質問${questionIndex + 1}の補足説明は1000文字以内で入力してください。`,
        );
      }
    }

    const answerType =
      rawQuestion.answerType === "text"
        ? "text"
        : rawQuestion.answerType === "choice"
          ? "choice"
          : Array.isArray(rawQuestion.options) && rawQuestion.options.length > 0
            ? "choice"
            : "text";
    const active = rawQuestion.active !== false;

    let options = [];
    if (answerType === "choice") {
      if (
        rawQuestion.options !== undefined &&
        rawQuestion.options !== null &&
        !Array.isArray(rawQuestion.options)
      ) {
        throw new ValidationError(
          `質問${questionIndex + 1}の選択肢の形式が正しくありません。`,
        );
      }
      const rawOptions = Array.isArray(rawQuestion.options)
        ? rawQuestion.options
        : [];

      if (active && rawOptions.length < 2) {
        throw new ValidationError(
          `質問${questionIndex + 1}には選択肢を2つ以上設定してください。`,
        );
      }
      if (rawOptions.length > MAX_OPTIONS) {
        throw new ValidationError(
          `質問${questionIndex + 1}の選択肢は${MAX_OPTIONS}個までです。`,
        );
      }

      const optionIds = new Set();
      options = rawOptions.map((rawOption, optionIndex) => {
        if (!rawOption || typeof rawOption !== "object") {
          throw new ValidationError(
            `質問${questionIndex + 1}の選択肢${optionIndex + 1}の形式が正しくありません。`,
          );
        }

        let optionId;
        if (
          rawOption.id === undefined ||
          rawOption.id === null ||
          rawOption.id === ""
        ) {
          optionId = newId("o");
        } else if (isValidId(rawOption.id)) {
          optionId = rawOption.id;
        } else {
          throw new ValidationError(
            `質問${questionIndex + 1}の選択肢${optionIndex + 1}のIDが不正です。`,
          );
        }
        if (optionIds.has(optionId)) {
          throw new ValidationError(
            `質問${questionIndex + 1}の選択肢IDが重複しています。`,
          );
        }
        optionIds.add(optionId);

        return {
          id: optionId,
          label: cleanText(
            rawOption.label,
            200,
            `質問${questionIndex + 1}の選択肢${optionIndex + 1}`,
          ),
        };
      });
    }

    let answerPlaceholder;
    if (
      typeof rawQuestion.answerPlaceholder === "string" &&
      rawQuestion.answerPlaceholder.trim() !== ""
    ) {
      answerPlaceholder = rawQuestion.answerPlaceholder.trim();
      if (answerPlaceholder.length > 200) {
        throw new ValidationError(
          `質問${questionIndex + 1}の回答欄のヒントは200文字以内で入力してください。`,
        );
      }
    }

    let reason;
    if (
      rawQuestion.reason &&
      typeof rawQuestion.reason === "object" &&
      rawQuestion.reason.enabled !== false
    ) {
      const reasonLabel =
        typeof rawQuestion.reason.label === "string" &&
        rawQuestion.reason.label.trim() !== ""
          ? rawQuestion.reason.label.trim()
          : "理由";
      if (reasonLabel.length > 100) {
        throw new ValidationError(
          `質問${questionIndex + 1}の理由欄の見出しは100文字以内で入力してください。`,
        );
      }

      let reasonPlaceholder;
      if (
        typeof rawQuestion.reason.placeholder === "string" &&
        rawQuestion.reason.placeholder.trim() !== ""
      ) {
        reasonPlaceholder = rawQuestion.reason.placeholder.trim();
        if (reasonPlaceholder.length > 300) {
          throw new ValidationError(
            `質問${questionIndex + 1}の理由欄のヒントは300文字以内で入力してください。`,
          );
        }
      }

      reason = {
        enabled: true,
        label: reasonLabel,
        required: rawQuestion.reason.required === true,
      };
      if (reasonPlaceholder) reason.placeholder = reasonPlaceholder;
    }

    const question = { id, text };
    if (description) question.description = description;
    question.answerType = answerType;
    question.active = active;
    if (answerPlaceholder) question.answerPlaceholder = answerPlaceholder;
    question.options = options;
    if (reason) question.reason = reason;
    return question;
  });
}

async function getQuestions(db) {
  const row = await db
    .prepare("SELECT value FROM config WHERE key = ?")
    .bind(QUESTIONS_KEY)
    .first();

  if (!row?.value) return [];

  try {
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((q) => q && typeof q.id === "string" && typeof q.text === "string")
      .map((q) => ({
        ...q,
        answerType:
          q.answerType === "text"
            ? "text"
            : q.answerType === "choice"
              ? "choice"
              : Array.isArray(q.options) && q.options.length > 0
                ? "choice"
                : "text",
        active: q.active !== false,
        options: Array.isArray(q.options) ? q.options : [],
      }));
  } catch (error) {
    console.error("質問設定の読み込みに失敗しました", error);
    return [];
  }
}

/**
 * 回答に含めてはいけない単語（NGワード）を読み込む。
 */
async function getNgWords(db) {
  const row = await db
    .prepare("SELECT value FROM config WHERE key = ?")
    .bind(NG_WORDS_KEY)
    .first();

  if (!row?.value) return [];

  try {
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((word) => typeof word === "string" && word.trim() !== "")
      .map((word) => word.trim())
      .slice(0, MAX_NG_WORDS);
  } catch (error) {
    console.error("NGワードの読み込みに失敗しました", error);
    return [];
  }
}

/**
 * NGワードを、表記ゆれ（全角/半角・ひらがな/カタカナ・空白・記号）を
 * 無視して比較できる形にそろえる。
 */
function normalizeForMatch(value) {
  return normalizeAnswerKey(value);
}

/**
 * テキストに含まれるNGワードを探し、見つかった単語を返す。
 */
function findBannedWord(text, ngWords) {
  const normalizedText = normalizeForMatch(text);
  if (!normalizedText) return null;

  for (const word of ngWords) {
    const normalizedWord = normalizeForMatch(word);
    if (normalizedWord && normalizedText.includes(normalizedWord)) {
      return word;
    }
  }

  return null;
}

/**
 * 管理画面から送られてきたNGワードを検証・正規化する。
 */
function validateNgWords(input) {
  if (!Array.isArray(input)) {
    throw new ValidationError("NGワードの形式が正しくありません。");
  }

  const words = [];
  const seen = new Set();

  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const word = raw.trim();
    if (!word) continue;
    if (word.length > MAX_NG_WORD_LENGTH) {
      throw new ValidationError(
        `NGワードは1つ${MAX_NG_WORD_LENGTH}文字以内で登録してください。`,
      );
    }

    const key = normalizeForMatch(word);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    words.push(word);
  }

  if (words.length > MAX_NG_WORDS) {
    throw new ValidationError(`NGワードは${MAX_NG_WORDS}個まで登録できます。`);
  }

  return words;
}

/* ------------------------------------------------------------------ */
/* D1 スキーマの自動初期化                                            */
/* ------------------------------------------------------------------ */

/*
 * 初回アクセス時にテーブルが無ければ作成し、質問が未登録なら初期質問を入れる。
 * setup.sql を手で実行し忘れても動くようにするための保険。
 */
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS responses (
    id TEXT PRIMARY KEY,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    question_count INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS answers (
    response_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    option_id TEXT,
    answer_text TEXT,
    reason_text TEXT,
    answered_at TEXT NOT NULL,
    PRIMARY KEY (response_id, question_id),
    FOREIGN KEY (response_id) REFERENCES responses(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_answers_question
    ON answers (question_id, option_id)`,
  `CREATE INDEX IF NOT EXISTS idx_responses_completed
    ON responses (completed_at)`,
];

let schemaReady = false;

async function ensureSchema(db) {
  if (schemaReady) return;

  for (const statement of SCHEMA_STATEMENTS) {
    await db.prepare(statement).run();
  }

  const row = await db
    .prepare("SELECT value FROM config WHERE key = ?")
    .bind(QUESTIONS_KEY)
    .first();

  if (!row?.value) {
    await db
      .prepare(
        "INSERT OR IGNORE INTO config (key, value, updated_at) VALUES (?, ?, ?)",
      )
      .bind(QUESTIONS_KEY, JSON.stringify(DEFAULT_QUESTIONS), nowIso())
      .run();
  }

  const ngRow = await db
    .prepare("SELECT value FROM config WHERE key = ?")
    .bind(NG_WORDS_KEY)
    .first();

  if (!ngRow?.value) {
    await db
      .prepare(
        "INSERT OR IGNORE INTO config (key, value, updated_at) VALUES (?, ?, ?)",
      )
      .bind(NG_WORDS_KEY, JSON.stringify(DEFAULT_NG_WORDS), nowIso())
      .run();
  }

  schemaReady = true;
}

/* ------------------------------------------------------------------ */
/* 認証                                                               */
/* ------------------------------------------------------------------ */

function bytesToBase64Url(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function base64UrlToBytes(value) {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256(value) {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}

async function passwordsMatch(input, expected) {
  const [a, b] = await Promise.all([sha256(input), sha256(expected)]);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmacBase64Url(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(data),
  );
  return bytesToBase64Url(new Uint8Array(signature));
}

async function createSessionToken(secret) {
  const payload = bytesToBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        exp: Date.now() + SESSION_TTL_SECONDS * 1000,
        sid: crypto.randomUUID(),
      }),
    ),
  );
  const signature = await hmacBase64Url(secret, payload);
  return `${payload}.${signature}`;
}

async function verifySessionToken(c) {
  const secret = c.env.SESSION_SECRET;
  if (!secret) return false;

  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;

  const expected = await hmacBase64Url(secret, payload);
  if (!constantTimeEqual(signature, expected)) return false;

  try {
    const data = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(payload)),
    );
    return typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

async function requireAdmin(c, next) {
  if (!(await verifySessionToken(c))) {
    return jsonError(c, 401, "ログインが必要です。");
  }
  return next();
}

/* ログイン試行の簡易レート制限（Workersの同一インスタンス内） */
const loginAttempts = new Map();

function clientIp(c) {
  return c.req.header("CF-Connecting-IP") || "unknown";
}

function loginBlockSeconds(ip) {
  const record = loginAttempts.get(ip);
  if (!record) return 0;
  if (Date.now() > record.resetAt) {
    loginAttempts.delete(ip);
    return 0;
  }
  if (record.count < LOGIN_MAX_FAILURES) return 0;
  return Math.max(1, Math.ceil((record.resetAt - Date.now()) / 1000));
}

function recordLoginFailure(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now > record.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }
  record.count += 1;
  if (loginAttempts.size > 1000) {
    for (const [key, value] of loginAttempts) {
      if (now > value.resetAt) loginAttempts.delete(key);
    }
  }
}

function cookieOptions(c) {
  return {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Strict",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

/* ------------------------------------------------------------------ */
/* セキュリティヘッダー / CSRF                                          */
/* ------------------------------------------------------------------ */

app.use("*", async (c, next) => {
  await next();
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    c.header(key, value);
  }
});

app.use("/api/admin/*", async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origin = c.req.header("Origin");
    if (origin) {
      let expected;
      try {
        expected = new URL(c.req.url).origin;
      } catch {
        expected = "";
      }
      if (origin !== expected) {
        return jsonError(c, 403, "不正なリクエストです。");
      }
    }
  }
  await next();
});

/* ------------------------------------------------------------------ */
/* 公開API                                                            */
/* ------------------------------------------------------------------ */

app.get("/api/health", async (c) => {
  if (!c.env.DB) {
    return c.json(
      {
        ok: false,
        db: "missing",
        message:
          "D1 バインディングがありません。Pages の Bindings で変数名 DB を設定してください。",
      },
      503,
    );
  }

  try {
    await ensureSchema(c.env.DB);
    const row = await c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM config WHERE key = ?",
    )
      .bind(QUESTIONS_KEY)
      .first();
    return c.json({
      ok: true,
      db: "connected",
      schema: "ready",
      seeded: Number(row?.count ?? 0) > 0,
    });
  } catch (error) {
    console.error("ヘルスチェックに失敗しました", error);
    return c.json(
      {
        ok: false,
        db: "error",
        message:
          "D1 に接続できませんでした。バインディング名が DB か、データベースが存在するか確認してください。",
      },
      503,
    );
  }
});

app.use("/api/*", async (c, next) => {
  if (!c.env.DB) {
    return jsonError(
      c,
      503,
      "D1 バインディングがありません。Pages の Bindings で変数名 DB を設定してください。",
    );
  }

  try {
    await ensureSchema(c.env.DB);
  } catch (error) {
    console.error("D1 の初期化に失敗しました", error);
    return jsonError(
      c,
      503,
      "データベースに接続できませんでした。D1 のバインディング名が DB か確認してください。",
    );
  }

  await next();
});

app.get("/api/questions", async (c) => {
  const questions = (await getQuestions(c.env.DB)).filter(
    (question) => question.active !== false,
  );
  return c.json({ questions, count: questions.length });
});

app.post("/api/sessions", async (c) => {
  const questions = (await getQuestions(c.env.DB)).filter(
    (question) => question.active !== false,
  );
  if (questions.length === 0) {
    return jsonError(c, 409, "現在、回答できる質問がありません。");
  }

  const id = crypto.randomUUID();
  const startedAt = nowIso();
  await c.env.DB.prepare(
    "INSERT INTO responses (id, started_at, question_count) VALUES (?, ?, ?)",
  )
    .bind(id, startedAt, questions.length)
    .run();

  return c.json(
    {
      id,
      startedAt,
      questionCount: questions.length,
      answeredCount: 0,
      questions,
    },
    201,
  );
});

app.get("/api/sessions/:id", async (c) => {
  const id = c.req.param("id");
  if (!isValidId(id)) return jsonError(c, 400, "回答IDが不正です。");

  const response = await c.env.DB.prepare(
    "SELECT id, started_at, completed_at, question_count FROM responses WHERE id = ?",
  )
    .bind(id)
    .first();

  if (!response) return jsonError(c, 404, "回答が見つかりません。");

  const answers = await c.env.DB.prepare(
    "SELECT question_id, option_id, answer_text, reason_text FROM answers WHERE response_id = ?",
  )
    .bind(id)
    .all();

  return c.json({
    id: response.id,
    startedAt: response.started_at,
    completed: Boolean(response.completed_at),
    questionCount: response.question_count,
    answers: answers.results.map((row) => ({
      questionId: row.question_id,
      optionId: row.option_id,
      answerText: row.answer_text,
      reasonText: row.reason_text,
    })),
  });
});

app.post("/api/sessions/:id/answers", async (c) => {
  const id = c.req.param("id");
  if (!isValidId(id)) return jsonError(c, 400, "回答IDが不正です。");

  const body = await readJson(c);
  if (!body || typeof body !== "object") {
    return jsonError(c, 400, "回答データが正しくありません。");
  }

  const { questionId } = body;
  if (!isValidId(questionId)) {
    return jsonError(c, 400, "回答データが正しくありません。");
  }

  const questions = await getQuestions(c.env.DB);
  const question = questions.find((item) => item.id === questionId);
  if (!question || question.active === false) {
    return jsonError(c, 400, "この質問は現在回答できません。");
  }

  let optionId = null;
  let answerText = null;
  if (question.answerType === "choice") {
    if (
      !isValidId(body.optionId) ||
      !question.options.some((option) => option.id === body.optionId)
    ) {
      return jsonError(c, 400, "選択肢が正しくありません。");
    }
    optionId = body.optionId;
  } else {
    if (typeof body.answerText !== "string" || !body.answerText.trim()) {
      return jsonError(c, 400, "回答を入力してください。");
    }
    answerText = body.answerText.trim();
    if (answerText.length > MAX_ANSWER_LENGTH) {
      return jsonError(
        c,
        400,
        `回答は${MAX_ANSWER_LENGTH}文字以内で入力してください。`,
      );
    }
  }

  let reasonText = null;
  if (question.reason?.enabled) {
    if (
      body.reasonText !== undefined &&
      body.reasonText !== null &&
      typeof body.reasonText !== "string"
    ) {
      return jsonError(c, 400, "理由の形式が正しくありません。");
    }
    reasonText =
      typeof body.reasonText === "string" ? body.reasonText.trim() : "";

    if (reasonText.length > MAX_REASON_LENGTH) {
      return jsonError(
        c,
        400,
        `${question.reason.label || "理由"}は${MAX_REASON_LENGTH}文字以内で入力してください。`,
      );
    }
    if (question.reason.required && !reasonText) {
      return jsonError(
        c,
        400,
        `${question.reason.label || "理由"}を入力してください。`,
      );
    }
    if (!reasonText) reasonText = null;
  }

  const ngWords = await getNgWords(c.env.DB);
  if (ngWords.length > 0) {
    const banned =
      findBannedWord(answerText ?? "", ngWords) ??
      findBannedWord(reasonText ?? "", ngWords);
    if (banned) {
      return jsonError(
        c,
        400,
        `「${banned}」という言葉は使用できません。別の表現で入力してください。`,
      );
    }
  }

  const response = await c.env.DB.prepare(
    "SELECT id, completed_at, question_count FROM responses WHERE id = ?",
  )
    .bind(id)
    .first();
  if (!response) return jsonError(c, 404, "回答が見つかりません。");
  if (response.completed_at) {
    return jsonError(c, 409, "この回答はすでに完了しています。");
  }

  const answeredAt = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO answers (response_id, question_id, option_id, answer_text, reason_text, answered_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(response_id, question_id)
     DO UPDATE SET
       option_id = excluded.option_id,
       answer_text = excluded.answer_text,
       reason_text = excluded.reason_text,
       answered_at = excluded.answered_at`,
  )
    .bind(id, questionId, optionId, answerText, reasonText, answeredAt)
    .run();

  const countRow = await c.env.DB.prepare(
    "SELECT COUNT(*) AS count FROM answers WHERE response_id = ?",
  )
    .bind(id)
    .first();

  return c.json({
    ok: true,
    answeredCount: Number(countRow?.count ?? 0),
    questionCount: response.question_count,
    answer: {
      questionId,
      optionId,
      answerText,
      reasonText,
    },
  });
});

app.post("/api/sessions/:id/complete", async (c) => {
  const id = c.req.param("id");
  if (!isValidId(id)) return jsonError(c, 400, "回答IDが不正です。");

  const response = await c.env.DB.prepare(
    "SELECT id, completed_at, question_count FROM responses WHERE id = ?",
  )
    .bind(id)
    .first();
  if (!response) return jsonError(c, 404, "回答が見つかりません。");

  if (response.completed_at) {
    return c.json({ ok: true, completed: true });
  }

  const countRow = await c.env.DB.prepare(
    "SELECT COUNT(*) AS count FROM answers WHERE response_id = ?",
  )
    .bind(id)
    .first();
  const answeredCount = Number(countRow?.count ?? 0);

  if (answeredCount < response.question_count) {
    return jsonError(
      c,
      400,
      `未回答の質問があります（${answeredCount}/${response.question_count}）。`,
    );
  }

  await c.env.DB.prepare(
    "UPDATE responses SET completed_at = ? WHERE id = ? AND completed_at IS NULL",
  )
    .bind(nowIso(), id)
    .run();

  return c.json({ ok: true, completed: true });
});

/* ------------------------------------------------------------------ */
/* 管理API                                                            */
/* ------------------------------------------------------------------ */

app.post("/api/admin/login", async (c) => {
  const env = c.env;
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return jsonError(
      c,
      503,
      "管理者パスワードが設定されていません。Cloudflare のシークレットを設定してください。",
    );
  }

  const ip = clientIp(c);
  const blockedFor = loginBlockSeconds(ip);
  if (blockedFor > 0) {
    c.header("Retry-After", String(blockedFor));
    return jsonError(
      c,
      429,
      `ログイン試行が多すぎます。${Math.ceil(blockedFor / 60)}分後にもう一度お試しください。`,
    );
  }

  const body = await readJson(c);
  const password = body?.password;
  if (typeof password !== "string" || password.length === 0) {
    return jsonError(c, 400, "パスワードを入力してください。");
  }

  const ok = await passwordsMatch(password, env.ADMIN_PASSWORD);
  if (!ok) {
    recordLoginFailure(ip);
    return jsonError(c, 401, "パスワードが正しくありません。");
  }

  loginAttempts.delete(ip);
  const token = await createSessionToken(env.SESSION_SECRET);
  setCookie(c, SESSION_COOKIE, token, cookieOptions(c));
  return c.json({ ok: true });
});

app.post("/api/admin/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE, {
    path: "/",
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Strict",
  });
  return c.json({ ok: true });
});

app.get("/api/admin/me", requireAdmin, (c) => {
  return c.json({ authenticated: true });
});

app.get("/api/admin/questions", requireAdmin, async (c) => {
  const questions = await getQuestions(c.env.DB);
  return c.json({ questions });
});

app.put("/api/admin/questions", requireAdmin, async (c) => {
  const body = await readJson(c);
  if (!body || !Array.isArray(body.questions)) {
    return jsonError(c, 400, "質問データの形式が正しくありません。");
  }

  let questions;
  try {
    questions = normalizeQuestions(body.questions);
  } catch (error) {
    if (error instanceof ValidationError) {
      return jsonError(c, 400, error.message);
    }
    throw error;
  }

  await c.env.DB.prepare(
    `INSERT INTO config (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(QUESTIONS_KEY, JSON.stringify(questions), nowIso())
    .run();

  return c.json({ ok: true, questions });
});

app.get("/api/admin/ngwords", requireAdmin, async (c) => {
  const words = await getNgWords(c.env.DB);
  return c.json({ words });
});

app.put("/api/admin/ngwords", requireAdmin, async (c) => {
  const body = await readJson(c);

  let words;
  try {
    words = validateNgWords(body?.words);
  } catch (error) {
    if (error instanceof ValidationError) {
      return jsonError(c, 400, error.message);
    }
    throw error;
  }

  await c.env.DB.prepare(
    `INSERT INTO config (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(NG_WORDS_KEY, JSON.stringify(words), nowIso())
    .run();

  return c.json({ ok: true, words });
});

app.get("/api/admin/stats", requireAdmin, async (c) => {
  const db = c.env.DB;

  const [questions, countResult, totals, answerTotals, entryResult] =
    await Promise.all([
      getQuestions(db),
      db
        .prepare(
          `SELECT question_id, option_id, COUNT(*) AS count
           FROM answers
           WHERE option_id IS NOT NULL
           GROUP BY question_id, option_id`,
        )
        .all(),
      db
        .prepare(
          `SELECT
             COUNT(*) AS totalResponses,
             COALESCE(SUM(CASE WHEN completed_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS completedResponses,
             MAX(completed_at) AS lastCompletedAt
           FROM responses`,
        )
        .first(),
      db.prepare("SELECT COUNT(*) AS totalAnswers FROM answers").first(),
      db
        .prepare(
          `SELECT question_id, option_id, answer_text, reason_text, answered_at
           FROM answers
           ORDER BY answered_at DESC`,
        )
        .all(),
    ]);

  const counts = new Map();
  for (const row of countResult.results) {
    const key = `${row.question_id}\u0000${row.option_id}`;
    counts.set(key, Number(row.count));
  }

  const entriesByQuestion = new Map();
  for (const row of entryResult.results) {
    if (!entriesByQuestion.has(row.question_id)) {
      entriesByQuestion.set(row.question_id, []);
    }
    entriesByQuestion.get(row.question_id).push(row);
  }

  const questionStats = questions.map((question) => {
    const entries = entriesByQuestion.get(question.id) ?? [];
    const reasonCount = entries.filter(
      (entry) => entry.reason_text && entry.reason_text.trim() !== "",
    ).length;

    if (question.answerType === "text") {
      const answerCount = entries.length;
      return {
        id: question.id,
        text: question.text,
        description: question.description ?? null,
        answerType: "text",
        active: question.active !== false,
        answerCount,
        reasonCount,
        options: [],
        topOption: [],
        groups: buildTextGroups(entries, answerCount),
        textEntries: entries.map((entry) => ({
          answerText: entry.answer_text ?? "",
          reasonText: entry.reason_text ?? null,
          answeredAt: entry.answered_at,
        })),
        reasonEntries: [],
      };
    }

    const optionLabels = new Map(
      question.options.map((option) => [option.id, option.label]),
    );

    let answerCount = 0;
    let topCount = 0;

    const options = question.options.map((option) => {
      const count = counts.get(`${question.id}\u0000${option.id}`) ?? 0;
      answerCount += count;
      if (count > topCount) topCount = count;
      return { ...option, count };
    });

    return {
      id: question.id,
      text: question.text,
      description: question.description ?? null,
      answerType: "choice",
      active: question.active !== false,
      answerCount,
      reasonCount,
      options: options.map((option) => ({
        ...option,
        percent:
          answerCount > 0
            ? Math.round((option.count / answerCount) * 1000) / 10
            : 0,
        isTop: topCount > 0 && option.count === topCount,
      })),
      topOption:
        topCount > 0
          ? options
              .filter((option) => option.count === topCount)
              .map((option) => ({
                id: option.id,
                label: option.label,
                count: option.count,
              }))
          : [],
      groups: [],
      textEntries: [],
      reasonEntries: entries
        .filter((entry) => entry.reason_text && entry.reason_text.trim() !== "")
        .map((entry) => ({
          optionId: entry.option_id,
          optionLabel: entry.option_id
            ? optionLabels.get(entry.option_id) ?? null
            : null,
          reasonText: entry.reason_text,
          answeredAt: entry.answered_at,
        })),
    };
  });

  return c.json({
    generatedAt: nowIso(),
    totals: {
      totalResponses: Number(totals?.totalResponses ?? 0),
      completedResponses: Number(totals?.completedResponses ?? 0),
      totalAnswers: Number(answerTotals?.totalAnswers ?? 0),
      questionCount: questions.length,
      activeQuestionCount: questions.filter(
        (question) => question.active !== false,
      ).length,
      lastCompletedAt: totals?.lastCompletedAt ?? null,
    },
    questions: questionStats,
  });
});

/* ------------------------------------------------------------------ */
/* 管理画面（認証必須）                                                */
/* ------------------------------------------------------------------ */

async function assetResponse(c, path, status = 200) {
  const url = new URL(path, c.req.url);
  const asset = await c.env.ASSETS.fetch(new Request(url, { method: "GET" }));

  if (!asset.ok) {
    return c.text("ページを読み込めませんでした。", 500);
  }

  const headers = new Headers(asset.headers);
  headers.set("Cache-Control", "no-store");
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }

  return new Response(asset.body, { status, headers });
}

app.get("/admin", async (c) => {
  if (!(await verifySessionToken(c))) {
    return c.redirect("/admin/login", 302);
  }
  return assetResponse(c, "/admin.html");
});

app.get("/admin/", async (c) => {
  if (!(await verifySessionToken(c))) {
    return c.redirect("/admin/login", 302);
  }
  return assetResponse(c, "/admin.html");
});

app.get("/admin/login", async (c) => {
  if (await verifySessionToken(c)) {
    return c.redirect("/admin", 302);
  }
  return assetResponse(c, "/login.html");
});

app.get("/admin.html", (c) => c.redirect("/admin", 302));
app.get("/login.html", (c) => c.redirect("/admin/login", 302));

/* ------------------------------------------------------------------ */
/* 静的ファイル / フォールバック                                       */
/* ------------------------------------------------------------------ */

app.get("*", async (c) => {
  if (c.req.path.startsWith("/api/")) {
    return jsonError(c, 404, "APIが見つかりません。");
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return jsonError(c, 404, "APIが見つかりません。");
  }
  return c.text("ページが見つかりません。", 404);
});

app.onError((error, c) => {
  console.error(error);
  return jsonError(c, 500, "サーバーエラーが発生しました。");
});

export default app;
