const STORAGE_KEY = "qa_survey_session_v1";
const LOADER_MIN_MS = 900;
const ANSWER_MAX_LENGTH = 1000;
const REASON_MAX_LENGTH = 1000;

const el = {
  loader: document.getElementById("site-loader"),
  startScreen: document.getElementById("screen-start"),
  questionScreen: document.getElementById("screen-question"),
  completeScreen: document.getElementById("screen-complete"),
  questionCount: document.getElementById("question-count"),
  estimatedTime: document.getElementById("estimated-time"),
  emptyNotice: document.getElementById("empty-notice"),
  metaRow: document.getElementById("meta-row"),
  startButton: document.getElementById("start-button"),
  startButtonLabel: document.getElementById("start-button-label"),
  resumeBanner: document.getElementById("resume-banner"),
  resumeProgress: document.getElementById("resume-progress"),
  resumeButton: document.getElementById("resume-button"),
  discardButton: document.getElementById("discard-button"),
  progressLabel: document.getElementById("progress-label"),
  progressPercent: document.getElementById("progress-percent"),
  progressTrack: document.getElementById("progress-track"),
  progressFill: document.getElementById("progress-fill"),
  questionKicker: document.getElementById("question-kicker"),
  questionText: document.getElementById("question-text"),
  questionDescription: document.getElementById("question-description"),
  answerArea: document.getElementById("answer-area"),
  reasonArea: document.getElementById("reason-area"),
  reasonLabel: document.getElementById("reason-label"),
  reasonTag: document.getElementById("reason-tag"),
  reasonInput: document.getElementById("reason-input"),
  reasonCounter: document.getElementById("reason-counter"),
  answerError: document.getElementById("answer-error"),
  backButton: document.getElementById("back-button"),
  saveHint: document.getElementById("save-hint"),
  nextButton: document.getElementById("next-button"),
  nextButtonLabel: document.getElementById("next-button-label"),
  homeButton: document.getElementById("home-button"),
  toast: document.getElementById("toast"),
  year: document.getElementById("year"),
};

const state = {
  questions: [],
  responseId: null,
  index: 0,
  answers: new Map(),
  submitting: false,
  starting: false,
  resume: null,
  completed: false,
  questionMode: null,
};

let toastTimer = null;
let loaderStartedAt = 0;

/* ------------------------------------------------------------------ */
/* ユーティリティ                                                      */
/* ------------------------------------------------------------------ */

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: "same-origin",
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(data?.error || "通信に失敗しました。");
    error.status = response.status;
    if (data?.code) error.code = data.code;
    throw error;
  }
  return data;
}

async function refreshQuestions() {
  try {
    const data = await api("/api/questions");
    state.questions = Array.isArray(data.questions) ? data.questions : [];
  } catch {
    // 取得できない場合は今の状態のままにする
  }
}

function showToast(message, type = "error") {
  if (!el.toast) return;
  clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.className = `toast ${type === "success" ? "is-success" : "is-error"}`;
  el.toast.hidden = false;
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 4200);
}

function showScreen(name) {
  const screens = {
    start: el.startScreen,
    question: el.questionScreen,
    complete: el.completeScreen,
  };
  for (const [key, screen] of Object.entries(screens)) {
    if (screen) screen.hidden = key !== name;
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function hideLoader() {
  if (!el.loader) return;
  const elapsed = performance.now() - loaderStartedAt;
  const wait = Math.max(0, LOADER_MIN_MS - elapsed);
  setTimeout(() => {
    el.loader.classList.add("is-hiding");
    document.body.classList.remove("is-loading");
    setTimeout(() => {
      el.loader.hidden = true;
      el.loader.classList.remove("is-hiding");
    }, 620);
  }, wait);
}

function formatTime(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return "--";
  return String(Math.max(1, Math.round(minutes)));
}

function readStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.id === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function storeSession(id) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ id, savedAt: new Date().toISOString() }),
    );
  } catch {
    // ブラウザの保存領域が使えない場合は何もしない
  }
}

function clearStoredSession() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function createAnswer(optionId, answerText, reasonText) {
  return {
    optionId: optionId || null,
    answerText: answerText || null,
    reasonText: reasonText || null,
  };
}

function answerFor(questionId) {
  return state.answers.get(questionId) || null;
}

function isQuestionAnswered(question, answer) {
  if (!answer) return false;
  if (question.answerType === "choice") {
    return Boolean(answer.optionId);
  }
  return Boolean(answer.answerText && answer.answerText.trim());
}

function truncate(value, length) {
  const text = String(value ?? "").trim();
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

/* ------------------------------------------------------------------ */
/* 初期化                                                              */
/* ------------------------------------------------------------------ */

async function init() {
  loaderStartedAt = performance.now();
  if (el.year) el.year.textContent = String(new Date().getFullYear());
  bindEvents();

  try {
    const data = await api("/api/questions");
    state.questions = Array.isArray(data.questions) ? data.questions : [];
  } catch (error) {
    state.questions = [];
    el.questionCount.textContent = "0";
    el.estimatedTime.textContent = "--";
    el.emptyNotice.textContent =
      error.message ||
      "質問を読み込めませんでした。時間をおいてページを再読み込みしてください。";
    el.emptyNotice.hidden = false;
    el.startButton.disabled = true;
    el.startButtonLabel.textContent = "読み込みエラー";
    showToast(error.message || "質問を読み込めませんでした。");
    hideLoader();
    return;
  }

  renderStartMeta();
  await checkResume();
  hideLoader();
}

function renderStartMeta() {
  const count = state.questions.length;
  el.questionCount.textContent = String(count);

  if (count === 0) {
    el.estimatedTime.textContent = "--";
    if (el.metaRow) el.metaRow.hidden = true;
    el.emptyNotice.hidden = false;
    el.startButton.disabled = true;
    el.startButtonLabel.textContent = "ただいま準備中";
    el.startButton.setAttribute("aria-disabled", "true");
    return;
  }

  if (el.metaRow) el.metaRow.hidden = false;
  el.emptyNotice.hidden = true;
  el.startButton.disabled = false;
  el.startButton.removeAttribute("aria-disabled");
  el.estimatedTime.textContent = formatTime(count * 0.4);
  el.startButtonLabel.textContent = "スタート";
}

async function checkResume() {
  const stored = readStoredSession();
  if (!stored) return;

  if (state.questions.length === 0) {
    clearStoredSession();
    return;
  }

  try {
    const session = await api(`/api/sessions/${encodeURIComponent(stored.id)}`);

    if (session.completed) {
      clearStoredSession();
      return;
    }

    const answers = new Map();
    for (const answer of session.answers || []) {
      if (!state.questions.some((question) => question.id === answer.questionId)) {
        clearStoredSession();
        return;
      }
      answers.set(
        answer.questionId,
        createAnswer(answer.optionId, answer.answerText, answer.reasonText),
      );
    }

    if (session.questionCount !== state.questions.length) {
      clearStoredSession();
      return;
    }

    const answeredCount = state.questions.filter((question) =>
      isQuestionAnswered(question, answers.get(question.id)),
    ).length;
    const firstUnanswered = state.questions.findIndex(
      (question) => !isQuestionAnswered(question, answers.get(question.id)),
    );

    state.resume = {
      id: stored.id,
      answers,
      questionCount: session.questionCount,
    };

    el.resumeProgress.textContent =
      firstUnanswered === -1
        ? `全${session.questionCount}問に回答済みです。`
        : `全${session.questionCount}問中 ${answeredCount}問回答済み`;
    el.resumeBanner.hidden = false;
    el.startButtonLabel.textContent = "最初から回答する";
  } catch (error) {
    if (error.status === 404) {
      clearStoredSession();
    }
    // それ以外のエラー時は、通常のスタート画面のままにする
  }
}

/* ------------------------------------------------------------------ */
/* イベント                                                            */
/* ------------------------------------------------------------------ */

function bindEvents() {
  el.startButton.addEventListener("click", () => {
    if (state.starting) return;
    startSurvey();
  });

  el.resumeButton.addEventListener("click", () => {
    resumeSurvey();
  });

  el.discardButton.addEventListener("click", () => {
    clearStoredSession();
    state.resume = null;
    el.resumeBanner.hidden = true;
    el.startButtonLabel.textContent = "スタート";
    showToast("新しい回答を開始できます。", "success");
  });

  el.backButton.addEventListener("click", () => {
    if (state.submitting || state.index <= 0) return;
    state.index -= 1;
    renderQuestion(false);
  });

  el.nextButton.addEventListener("click", () => {
    submitCurrentAnswer();
  });

  el.reasonInput.addEventListener("input", () => {
    const question = state.questions[state.index];
    if (question?.reason?.enabled) {
      const answer = answerFor(question.id) || createAnswer();
      answer.reasonText = el.reasonInput.value;
      state.answers.set(question.id, answer);
    }
    updateReasonCounter();
    updateNextState();
  });

  el.homeButton.addEventListener("click", () => {
    resetToStart();
  });
}

/* ------------------------------------------------------------------ */
/* 回答フロー                                                          */
/* ------------------------------------------------------------------ */

/*
 * 保存済みの回答セッションがサーバーに残っていない場合（データ削除・
 * 別端末での完了など）に、新しいセッションを開始して回答を継続できるようにする。
 */
async function startNewSession() {
  const session = await api("/api/sessions", { method: "POST" });
  if (Array.isArray(session.questions) && session.questions.length > 0) {
    state.questions = session.questions;
  }
  state.responseId = session.id;
  state.completed = false;
  storeSession(session.id);
  return session;
}

async function startSurvey() {
  if (state.questions.length === 0 || state.starting) return;

  state.starting = true;
  el.startButton.disabled = true;
  el.startButtonLabel.textContent = "準備しています...";

  try {
    const session = await api("/api/sessions", { method: "POST" });
    if (Array.isArray(session.questions) && session.questions.length > 0) {
      state.questions = session.questions;
    }
    state.responseId = session.id;
    state.index = 0;
    state.answers = new Map();
    state.completed = false;
    state.resume = null;
    storeSession(session.id);
    el.resumeBanner.hidden = true;
    showScreen("question");
    renderQuestion(true);
  } catch (error) {
    /* 質問がすべて削除された場合は、エラーではなく「準備中」の表示に戻す */
    if (error.code === "no_questions" || error.status === 409) {
      clearStoredSession();
      await refreshQuestions();
      renderStartMeta();
      showScreen("start");
      return;
    }

    showToast(error.message || "回答を開始できませんでした。");
    el.startButton.disabled = false;
    el.startButtonLabel.textContent = "スタート";
  } finally {
    state.starting = false;
  }
}

async function resumeSurvey() {
  if (!state.resume) return;

  state.responseId = state.resume.id;
  state.answers = new Map(state.resume.answers);
  state.completed = false;
  state.resume = null;
  el.resumeBanner.hidden = true;

  const firstUnanswered = state.questions.findIndex(
    (question) => !isQuestionAnswered(question, state.answers.get(question.id)),
  );

  if (firstUnanswered === -1) {
    state.index = state.questions.length - 1;
    showScreen("question");
    renderQuestion(false);
    await completeSurvey();
    return;
  }

  state.index = firstUnanswered;
  showScreen("question");
  renderQuestion(true);
  showToast("前回の続きから再開しました。", "success");
}

function renderQuestion(focus = true) {
  const question = state.questions[state.index];
  if (!question) return;

  const total = state.questions.length;
  const position = state.index + 1;
  const percent = Math.round((position / total) * 100);

  el.progressLabel.textContent = `質問 ${position} / ${total}`;
  el.progressPercent.textContent = `${percent}%`;
  el.progressTrack.setAttribute("aria-valuenow", String(percent));
  el.progressFill.style.width = `${percent}%`;

  el.questionKicker.textContent = `QUESTION ${String(position).padStart(2, "0")}`;
  el.questionText.textContent = question.text;
  el.questionText.setAttribute("tabindex", "-1");

  if (question.description) {
    el.questionDescription.textContent = question.description;
    el.questionDescription.hidden = false;
  } else {
    el.questionDescription.textContent = "";
    el.questionDescription.hidden = true;
  }

  el.answerError.hidden = true;
  el.answerError.textContent = "";
  el.answerArea.replaceChildren();
  el.answerArea.className = "answer-area";

  const answer = answerFor(question.id);
  state.questionMode = question.answerType === "text" ? "text" : "choice";

  if (state.questionMode === "choice") {
    renderChoiceAnswer(question, answer);
  } else {
    renderTextAnswer(question, answer);
  }

  renderReason(question, answer);

  el.backButton.hidden = state.index === 0;
  el.nextButtonLabel.textContent =
    state.index === total - 1 ? "回答を送信" : "次へ";

  updateNextState();

  if (focus) {
    const focusTarget =
      state.questionMode === "text"
        ? el.answerArea.querySelector("textarea")
        : el.answerArea.querySelector(".option.is-selected") ||
          el.answerArea.querySelector(".option");
    (focusTarget || el.questionText).focus({ preventScroll: true });
  }
}

function renderChoiceAnswer(question, answer) {
  const options = document.createElement("div");
  options.className = "options";

  for (const [optionIndex, option] of question.options.entries()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "option";
    button.dataset.optionId = option.id;
    button.disabled = state.submitting;
    button.setAttribute("role", "radio");
    button.setAttribute("aria-checked", String(answer?.optionId === option.id));

    if (answer?.optionId === option.id) {
      button.classList.add("is-selected");
    }

    const letter = document.createElement("span");
    letter.className = "option-letter";
    letter.setAttribute("aria-hidden", "true");
    letter.textContent = String.fromCharCode(65 + (optionIndex % 26));

    const label = document.createElement("span");
    label.className = "option-label";
    label.textContent = option.label;

    const check = document.createElement("span");
    check.className = "option-check";
    check.setAttribute("aria-hidden", "true");

    button.append(letter, label, check);
    button.addEventListener("click", () => selectOption(question, option));
    options.append(button);
  }

  el.answerArea.append(options);
  el.answerArea.setAttribute("role", "radiogroup");
  el.answerArea.setAttribute("aria-label", question.text);
}

function renderTextAnswer(question, answer) {
  const wrap = document.createElement("div");
  wrap.className = "text-answer";

  const label = document.createElement("label");
  label.className = "field-heading";
  label.htmlFor = "answer-input";
  label.append(document.createTextNode("あなたの回答"));
  const tag = document.createElement("span");
  tag.className = "field-tag is-required";
  tag.textContent = "必須";
  label.append(tag);

  const input = document.createElement("textarea");
  input.className = "text-input answer-input";
  input.id = "answer-input";
  input.rows = 4;
  input.maxLength = ANSWER_MAX_LENGTH;
  input.placeholder = question.answerPlaceholder || "回答を入力してください";
  input.value = answer?.answerText || "";
  input.addEventListener("input", () => {
    const existing = answerFor(question.id) || createAnswer();
    existing.answerText = input.value;
    state.answers.set(question.id, existing);
    updateAnswerCounter();
    updateNextState();
  });

  const meta = document.createElement("div");
  meta.className = "input-meta";
  const counter = document.createElement("span");
  counter.className = "char-counter";
  counter.id = "answer-counter";
  counter.textContent = `${input.value.length} / ${ANSWER_MAX_LENGTH}`;
  meta.append(counter);

  wrap.append(label, input, meta);
  el.answerArea.append(wrap);
  el.answerArea.removeAttribute("role");
  el.answerArea.removeAttribute("aria-label");
}

function renderReason(question, answer) {
  const reason = question.reason;
  if (!reason?.enabled) {
    el.reasonArea.hidden = true;
    el.reasonInput.value = "";
    return;
  }

  el.reasonArea.hidden = false;
  el.reasonLabel.textContent = reason.label || "理由";
  el.reasonTag.textContent = reason.required ? "必須" : "任意";
  el.reasonTag.className = reason.required ? "field-tag is-required" : "field-tag";
  el.reasonInput.placeholder =
    reason.placeholder || "理由があれば入力してください（任意）";
  el.reasonInput.value = answer?.reasonText || "";
  updateReasonCounter();
}

function updateAnswerCounter() {
  const counter = el.answerArea.querySelector("#answer-counter");
  const input = el.answerArea.querySelector(".answer-input");
  if (counter && input) {
    counter.textContent = `${input.value.length} / ${ANSWER_MAX_LENGTH}`;
  }
}

function updateReasonCounter() {
  if (!el.reasonCounter) return;
  el.reasonCounter.textContent = `${el.reasonInput.value.length} / ${REASON_MAX_LENGTH}`;
}

function selectOption(question, option) {
  if (state.submitting || state.completed) return;

  const existing = answerFor(question.id) || createAnswer();
  existing.optionId = option.id;
  state.answers.set(question.id, existing);

  for (const item of el.answerArea.querySelectorAll(".option")) {
    const selected = item.dataset.optionId === option.id;
    item.classList.toggle("is-selected", selected);
    item.setAttribute("aria-checked", String(selected));
  }

  updateNextState();

  const card = el.answerArea.querySelector(".option.is-selected");
  if (card) card.focus({ preventScroll: true });
}

function updateNextState() {
  const question = state.questions[state.index];
  if (!question) return;

  const answer = answerFor(question.id);
  const baseAnswered = isQuestionAnswered(question, answer);
  const reasonRequired = Boolean(question.reason?.enabled && question.reason.required);
  const reasonOk =
    !reasonRequired || Boolean(answer?.reasonText && answer.reasonText.trim());

  el.nextButton.disabled = state.submitting || !baseAnswered || !reasonOk;

  if (state.submitting) {
    el.saveHint.textContent = "回答を保存しています...";
  } else if (!baseAnswered) {
    el.saveHint.textContent =
      state.questionMode === "text"
        ? "回答を入力すると次へ進めます"
        : "選択肢を選ぶと次へ進めます";
  } else if (!reasonOk) {
    el.saveHint.textContent = "理由を入力すると次へ進めます";
  } else {
    el.saveHint.textContent =
      state.index === state.questions.length - 1
        ? "送信するとアンケートが完了します"
        : "内容を確認して次へ進んでください";
  }
}

function collectAnswer(question) {
  const answer = answerFor(question.id) || createAnswer();

  if (question.answerType === "choice") {
    if (!answer.optionId) {
      throw new Error("選択肢を選んでください。");
    }
    answer.answerText = null;
  } else {
    const input = el.answerArea.querySelector(".answer-input");
    answer.answerText = input ? input.value.trim() : (answer.answerText || "").trim();
    if (!answer.answerText) {
      throw new Error("回答を入力してください。");
    }
    answer.optionId = null;
  }

  if (question.reason?.enabled) {
    const reasonText = el.reasonInput.value.trim();
    if (question.reason.required && !reasonText) {
      throw new Error(`${question.reason.label || "理由"}を入力してください。`);
    }
    answer.reasonText = reasonText || null;
  } else {
    answer.reasonText = null;
  }

  state.answers.set(question.id, answer);
  return answer;
}

async function submitCurrentAnswer(retried = false) {
  if (state.submitting || state.completed || !state.responseId) return;

  const question = state.questions[state.index];
  if (!question) return;

  showAnswerError("");

  let answer;
  try {
    answer = collectAnswer(question);
  } catch (error) {
    showAnswerError(error.message);
    return;
  }

  state.submitting = true;
  updateNextState();
  setAnswerDisabled(true);

  try {
    await api(`/api/sessions/${encodeURIComponent(state.responseId)}/answers`, {
      method: "POST",
      body: JSON.stringify({
        questionId: question.id,
        optionId: answer.optionId,
        answerText: answer.answerText,
        reasonText: answer.reasonText,
      }),
    });

    state.submitting = false;
    setAnswerDisabled(false);

    if (state.index < state.questions.length - 1) {
      state.index += 1;
      renderQuestion(true);
    } else {
      await completeSurvey();
    }
  } catch (error) {
    state.submitting = false;
    setAnswerDisabled(false);

    if (error.status === 409) {
      await completeSurvey(true);
      return;
    }

    /*
     * 回答中の質問が管理画面で削除された場合は、エラーを出さずに
     * スタート画面へ戻して最新の質問を読み直す。
     */
    if (error.code === "question_unavailable") {
      clearStoredSession();
      await refreshQuestions();
      resetToStart();
      showToast("質問が更新されました。最初から回答してください。");
      return;
    }

    /*
     * セッションが見つからない（404）場合は、新しいセッションを開始して
     * 同じ回答をそのまま保存し直す。エラー画面で止まらないようにする。
     */
    if (error.status === 404 && !retried) {
      try {
        await startNewSession();
        const index = state.questions.findIndex(
          (item) => item.id === question.id,
        );
        if (index === -1) {
          resetToStart();
          showToast("質問が更新されました。最初から回答してください。");
          return;
        }
        state.index = index;
        renderQuestion(false);
        await submitCurrentAnswer(true);
        return;
      } catch (inner) {
        if (inner.code === "no_questions" || inner.status === 409) {
          clearStoredSession();
          await refreshQuestions();
          resetToStart();
          showToast("アンケートは現在準備中です。しばらくお待ちください。");
          return;
        }
        showAnswerError(
          "回答を保存できませんでした。ページを再読み込みしてください。",
        );
        updateNextState();
        return;
      }
    }

    showAnswerError(error.message || "回答を保存できませんでした。");
    updateNextState();
  }
}

function setAnswerDisabled(disabled) {
  for (const item of el.answerArea.querySelectorAll("button, textarea")) {
    item.disabled = disabled;
  }
  el.reasonInput.disabled = disabled;
  el.backButton.disabled = disabled;
}

function showAnswerError(message) {
  if (!el.answerError) return;
  el.answerError.textContent = message || "";
  el.answerError.hidden = !message;
}

async function completeSurvey(force = false) {
  if (!state.responseId) return;
  if (state.completed && force) return;

  el.nextButton.disabled = true;
  el.saveHint.textContent = "回答を保存しています...";

  try {
    await api(`/api/sessions/${encodeURIComponent(state.responseId)}/complete`, {
      method: "POST",
    });
    state.completed = true;
    state.responseId = null;
    clearStoredSession();
    showScreen("complete");
  } catch (error) {
    if (error.status === 404) {
      clearStoredSession();
      resetToStart();
      showToast(
        "回答が見つかりませんでした。お手数ですが最初から回答してください。",
      );
      return;
    }

    showToast(
      error.message || "回答の保存に失敗しました。もう一度お試しください。",
    );
    updateNextState();
  }
}

function resetToStart() {
  state.responseId = null;
  state.index = 0;
  state.answers = new Map();
  state.submitting = false;
  state.completed = false;
  state.resume = null;
  el.resumeBanner.hidden = true;
  renderStartMeta();
  showScreen("start");
  if (state.questions.length > 0) {
    el.startButtonLabel.textContent = "スタート";
  }
}

init();
