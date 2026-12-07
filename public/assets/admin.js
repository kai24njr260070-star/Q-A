const el = {
  toast: document.getElementById("toast"),
  updatedAt: document.getElementById("updated-at"),
  refreshButton: document.getElementById("refresh-button"),
  logoutButton: document.getElementById("logout-button"),
  statCompleted: document.getElementById("stat-completed"),
  statTotal: document.getElementById("stat-total"),
  statAnswers: document.getElementById("stat-answers"),
  statQuestions: document.getElementById("stat-questions"),
  statActiveQuestions: document.getElementById("stat-active-questions"),
  statLastCompleted: document.getElementById("stat-last-completed"),
  tabs: Array.from(document.querySelectorAll(".tab")),
  panels: {
    stats: document.getElementById("tab-stats"),
    questions: document.getElementById("tab-questions"),
    ngwords: document.getElementById("tab-ngwords"),
  },
  statsList: document.getElementById("stats-list"),
  statsEmpty: document.getElementById("stats-empty"),
  overviewSection: document.getElementById("overview-section"),
  overviewBody: document.getElementById("overview-body"),
  goQuestionsButton: document.getElementById("go-questions-button"),
  saveQuestions: document.getElementById("save-questions"),
  saveState: document.getElementById("save-state"),
  questionsEditor: document.getElementById("questions-editor"),
  addQuestion: document.getElementById("add-question"),
  ngInput: document.getElementById("ng-words-input"),
  ngCount: document.getElementById("ng-words-count"),
  ngSaveButton: document.getElementById("save-ngwords"),
  ngSaveState: document.getElementById("ng-save-state"),
};

const state = {
  activeTab: "stats",
  statsLoaded: false,
  questionsLoaded: false,
  draft: [],
  savedJson: "[]",
  dirty: false,
  saving: false,
  loadingStats: false,
  ngLoaded: false,
  ngDirty: false,
  ngSaving: false,
  ngSavedText: "",
  toastTimer: null,
};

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

  if (response.status === 401) {
    window.location.href = "/admin/login";
    const error = new Error("ログインが必要です。");
    error.status = 401;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(data?.error || "通信に失敗しました。");
    error.status = response.status;
    throw error;
  }

  return data;
}

function showToast(message, type = "error") {
  if (!el.toast) return;
  clearTimeout(state.toastTimer);
  el.toast.textContent = message;
  el.toast.className = `toast ${type === "success" ? "is-success" : "is-error"}`;
  el.toast.hidden = false;
  state.toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 4200);
}

function create(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatPercent(value) {
  const number = Number(value) || 0;
  if (number === 0) return "0%";
  if (Number.isInteger(number)) return `${number}%`;
  return `${number.toFixed(1)}%`;
}

function formatDateTime(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function deepCopy(value) {
  return JSON.parse(JSON.stringify(value));
}

function truncate(value, length) {
  const text = String(value ?? "").trim();
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

function answerTypeLabel(type) {
  return type === "text" ? "自由記述" : "単一選択";
}

function questionIsActive(question) {
  return question.active !== false;
}

/* ------------------------------------------------------------------ */
/* 初期化                                                              */
/* ------------------------------------------------------------------ */

async function init() {
  bindEvents();
  await loadStats();

  setInterval(() => {
    if (
      state.activeTab === "stats" &&
      document.visibilityState === "visible" &&
      !state.loadingStats
    ) {
      loadStats({ silent: true });
    }
  }, 30000);
}

function bindEvents() {
  el.refreshButton?.addEventListener("click", () => {
    if (state.activeTab === "stats") {
      loadStats();
      return;
    }
    if (state.activeTab === "ngwords") {
      loadNgWords();
      return;
    }
    if (
      state.dirty &&
      !window.confirm(
        "保存されていない変更があります。変更を破棄して再読み込みしますか？",
      )
    ) {
      return;
    }
    if (state.dirty) {
      state.draft = JSON.parse(state.savedJson);
      state.dirty = false;
      renderEditor();
      updateDirtyState();
    }
    loadQuestions(true);
  });

  el.logoutButton?.addEventListener("click", async () => {
    el.logoutButton.disabled = true;
    try {
      await api("/api/admin/logout", { method: "POST" });
    } catch {
      // ログアウトAPIが失敗してもログイン画面へ戻す
    } finally {
      window.location.href = "/admin/login";
    }
  });

  for (const tab of el.tabs) {
    tab.addEventListener("click", () => setTab(tab.dataset.tab));
  }

  el.goQuestionsButton?.addEventListener("click", () => setTab("questions"));

  el.addQuestion?.addEventListener("click", () => {
    state.draft.push({
      text: "",
      description: "",
      answerType: "choice",
      active: true,
      answerPlaceholder: "",
      options: [{ label: "" }, { label: "" }],
      reason: {
        enabled: true,
        label: "理由",
        placeholder: "",
        required: false,
      },
    });
    renderEditor();
    updateDirtyState();
    requestAnimationFrame(() => {
      const cards = el.questionsEditor.querySelectorAll(".editor-question");
      const last = cards[cards.length - 1];
      last?.querySelector('[data-field="text"]')?.focus();
    });
  });

  el.questionsEditor?.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    const card = target.closest(".editor-question");
    if (!card) return;
    const questionIndex = Number(card.dataset.index);
    const question = state.draft[questionIndex];
    if (!question) return;

    const field = target.dataset.field;
    if (field === "text") {
      question.text = target.value;
    } else if (field === "description") {
      question.description = target.value;
    } else if (field === "option") {
      const optionIndex = Number(target.dataset.optionIndex);
      if (question.options[optionIndex]) {
        question.options[optionIndex].label = target.value;
      }
    } else if (field === "answerPlaceholder") {
      question.answerPlaceholder = target.value;
    } else if (field === "reasonLabel") {
      if (question.reason) question.reason.label = target.value;
    } else if (field === "reasonPlaceholder") {
      if (question.reason) question.reason.placeholder = target.value;
    }
    updateDirtyState();
  });

  el.questionsEditor?.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    const card = target.closest(".editor-question");
    if (!card) return;
    const questionIndex = Number(card.dataset.index);
    const question = state.draft[questionIndex];
    if (!question) return;

    const field = target.dataset.field;

    if (field === "answerType") {
      const nextType = target.value === "text" ? "text" : "choice";
      question.answerType = nextType;
      if (nextType === "text") {
        question.options = [];
      } else {
        if (!Array.isArray(question.options)) question.options = [];
        if (question.options.length === 0) {
          question.options = [{ label: "" }, { label: "" }];
        }
      }
      renderEditor();
      updateDirtyState();
      return;
    }

    if (field === "active") {
      question.active = target.checked;
      renderEditor();
      updateDirtyState();
      return;
    }

    if (field === "reasonEnabled") {
      const enabled = target.checked;
      question.reason = {
        enabled,
        label: question.reason?.label || "理由",
        placeholder: question.reason?.placeholder || "",
        required: enabled ? question.reason?.required === true : false,
      };
      renderEditor();
      updateDirtyState();
      return;
    }

    if (field === "reasonRequired") {
      if (question.reason) question.reason.required = target.checked;
      updateDirtyState();
    }
  });

  el.questionsEditor?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    const actionButton = target.closest("[data-action]");
    if (!actionButton) return;

    const card = actionButton.closest(".editor-question");
    if (!card) return;
    const questionIndex = Number(card.dataset.index);
    const question = state.draft[questionIndex];
    if (!question) return;

    const action = actionButton.dataset.action;

    if (action === "add-option") {
      if (!Array.isArray(question.options)) question.options = [];
      if (question.options.length >= 20) {
        showToast("選択肢は20個までです。");
        return;
      }
      question.options.push({ label: "" });
      renderEditor();
      updateDirtyState();
      requestAnimationFrame(() => {
        const inputs = el.questionsEditor.querySelectorAll(
          `.editor-question[data-index="${questionIndex}"] [data-field="option"]`,
        );
        inputs[inputs.length - 1]?.focus();
      });
      return;
    }

    if (action === "remove-option") {
      if (questionIsActive(question) && question.options.length <= 2) {
        showToast("公開中の単一選択では選択肢が2つ以上必要です。");
        return;
      }
      const optionIndex = Number(
        actionButton.closest(".editor-option")?.dataset.optionIndex,
      );
      question.options.splice(optionIndex, 1);
      renderEditor();
      updateDirtyState();
      return;
    }

    if (action === "delete-question") {
      const label = question.text.trim() || `質問${questionIndex + 1}`;
      if (!window.confirm(`「${label}」を削除しますか？`)) return;
      state.draft.splice(questionIndex, 1);
      renderEditor();
      updateDirtyState();
      return;
    }

    if (action === "move-up" && questionIndex > 0) {
      [state.draft[questionIndex - 1], state.draft[questionIndex]] = [
        state.draft[questionIndex],
        state.draft[questionIndex - 1],
      ];
      renderEditor();
      updateDirtyState();
      return;
    }

    if (action === "move-down" && questionIndex < state.draft.length - 1) {
      [state.draft[questionIndex + 1], state.draft[questionIndex]] = [
        state.draft[questionIndex],
        state.draft[questionIndex + 1],
      ];
      renderEditor();
      updateDirtyState();
    }
  });

  el.saveQuestions?.addEventListener("click", saveQuestions);

  el.ngInput?.addEventListener("input", updateNgDirtyState);
  el.ngSaveButton?.addEventListener("click", saveNgWords);

  window.addEventListener("beforeunload", (event) => {
    if (state.dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
}

/* ------------------------------------------------------------------ */
/* タブ                                                                */
/* ------------------------------------------------------------------ */

function setTab(tab) {
  if (!tab || tab === state.activeTab) return;

  if (state.activeTab === "questions" && state.dirty) {
    const ok = window.confirm(
      "保存されていない変更があります。変更を破棄して移動しますか？",
    );
    if (!ok) return;
    state.draft = JSON.parse(state.savedJson);
    state.dirty = false;
    renderEditor();
  }

  state.activeTab = tab;

  for (const button of el.tabs) {
    const active = button.dataset.tab === tab;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  }

  for (const [key, panel] of Object.entries(el.panels)) {
    if (panel) panel.hidden = key !== tab;
  }

  if (tab === "questions" && !state.questionsLoaded) {
    loadQuestions();
  }

  if (tab === "stats" && !state.statsLoaded) {
    loadStats();
  }

  if (tab === "ngwords" && !state.ngLoaded) {
    loadNgWords();
  }
}

/* ------------------------------------------------------------------ */
/* 集計                                                                */
/* ------------------------------------------------------------------ */

async function loadStats({ silent = false } = {}) {
  if (state.loadingStats) return;
  state.loadingStats = true;
  if (el.refreshButton) el.refreshButton.disabled = true;

  try {
    const data = await api("/api/admin/stats");
    state.statsLoaded = true;
    renderStats(data);
    el.updatedAt.textContent = `最終更新 ${new Intl.DateTimeFormat("ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date())}`;
  } catch (error) {
    if (error.status !== 401 && !silent) {
      showToast(error.message || "集計データを取得できませんでした。");
    }
  } finally {
    state.loadingStats = false;
    if (el.refreshButton) el.refreshButton.disabled = false;
  }
}

function renderStats(data) {
  const totals = data.totals || {};
  el.statCompleted.textContent = String(totals.completedResponses ?? 0);
  el.statTotal.textContent = String(totals.totalResponses ?? 0);
  el.statAnswers.textContent = String(totals.totalAnswers ?? 0);
  el.statQuestions.textContent = String(totals.questionCount ?? 0);
  if (el.statActiveQuestions) {
    el.statActiveQuestions.textContent = `公開中 ${totals.activeQuestionCount ?? 0}問`;
  }

  const last = formatDateTime(totals.lastCompletedAt);
  el.statLastCompleted.textContent = last
    ? `最終回答 ${last}`
    : "まだ回答はありません";

  const questions = Array.isArray(data.questions) ? data.questions : [];

  if (questions.length === 0) {
    el.statsList.replaceChildren();
    el.statsList.hidden = true;
    el.statsEmpty.hidden = false;
    el.overviewSection.hidden = true;
    el.overviewBody.replaceChildren();
    return;
  }

  el.statsList.hidden = false;
  el.statsEmpty.hidden = true;
  el.overviewSection.hidden = false;
  el.statsList.replaceChildren();
  el.overviewBody.replaceChildren();

  questions.forEach((question, index) => {
    el.statsList.append(renderQuestionStat(question, index));
    el.overviewBody.append(renderOverviewRow(question));
  });
}

function renderQuestionStat(question, index) {
  const card = create("article", "stat-question");

  const header = create("div", "stat-question-header");
  const qIndex = create("span", "stat-q-index", `Q${index + 1}`);
  const titleWrap = create("div", "stat-q-title-wrap");
  const title = create("h3", "stat-q-title", question.text);
  const badges = create("div", "stat-q-badges");
  badges.append(
    create(
      "span",
      `type-badge ${question.answerType === "text" ? "is-text" : "is-choice"}`,
      answerTypeLabel(question.answerType),
    ),
  );
  if (!questionIsActive(question)) {
    badges.append(create("span", "status-badge is-draft", "下書き"));
  }
  titleWrap.append(title, badges);

  if (question.description) {
    titleWrap.append(
      create("p", "stat-q-description", question.description),
    );
  }

  const badge = create("span", "answer-badge", `${question.answerCount} 回答`);
  header.append(qIndex, titleWrap, badge);
  card.append(header);

  if (question.answerType === "text") {
    card.append(renderTextGroups(question));
    card.append(renderTextEntries(question));
  } else {
    const optionsWrap = create("div", "stat-options");
    for (const option of question.options) {
      optionsWrap.append(renderOptionStat(option));
    }
    card.append(optionsWrap);
    card.append(renderReasonEntries(question));
  }

  return card;
}

function renderTextGroups(question) {
  const section = create("div", "text-groups");
  const groups = Array.isArray(question.groups) ? question.groups : [];

  if (groups.length === 0) return section;

  const heading = create("div", "text-groups-heading");
  const titleWrap = create("div");
  titleWrap.append(create("h4", undefined, "回答の内訳"));
  titleWrap.append(
    create(
      "p",
      "text-groups-note",
      "似ている回答（表記ゆれ・ひらがな/カタカナなど）をまとめて集計しています。",
    ),
  );
  heading.append(
    titleWrap,
    create("span", "text-groups-count", `${groups.length}種類`),
  );
  section.append(heading);

  const list = create("div", "stat-options");
  for (const group of groups) {
    list.append(renderOptionStat(group, "件"));
  }
  section.append(list);
  return section;
}

function renderTextEntries(question) {
  const section = create("div", "text-answers");
  const heading = create("div", "text-answers-heading");
  heading.append(create("h4", undefined, "回答一覧"));
  heading.append(
    create(
      "span",
      "text-answers-count",
      `${question.answerCount}件${question.reasonCount ? ` / 理由 ${question.reasonCount}件` : ""}`,
    ),
  );
  section.append(heading);

  if (!question.textEntries || question.textEntries.length === 0) {
    section.append(
      create("p", "text-answers-empty", "まだ回答はありません。"),
    );
    return section;
  }

  const list = create("ul", "text-answer-list");
  question.textEntries.forEach((entry, index) => {
    const item = create("li", "text-answer-item");
    const top = create("div", "text-answer-top");
    top.append(
      create("span", "text-answer-index", String(question.textEntries.length - index)),
      create("p", "text-answer-body", entry.answerText || "（空の回答）"),
    );
    item.append(top);

    if (entry.reasonText) {
      const reason = create("p", "text-answer-reason");
      const label = question.reason?.label || "理由";
      reason.append(create("span", "reason-prefix", label));
      reason.append(document.createTextNode(entry.reasonText));
      item.append(reason);
    }

    const time = formatDateTime(entry.answeredAt);
    if (time) {
      item.append(create("span", "text-answer-time", time));
    }
    list.append(item);
  });
  section.append(list);
  return section;
}

function renderReasonEntries(question) {
  const section = create("div", "reason-entries");
  const entries = Array.isArray(question.reasonEntries)
    ? question.reasonEntries
    : [];

  if (entries.length === 0) return section;

  const details = document.createElement("details");
  details.className = "reason-details";
  const summary = document.createElement("summary");
  summary.append(
    create("span", "reason-summary-label", question.reason?.label || "理由"),
    create("span", "reason-summary-count", `${entries.length}件`),
  );
  details.append(summary);

  const list = create("ul", "reason-list");
  for (const entry of entries) {
    const item = create("li", "reason-item");
    if (entry.optionLabel) {
      item.append(create("span", "reason-option", entry.optionLabel));
    }
    item.append(create("p", "reason-text", entry.reasonText));
    list.append(item);
  }
  details.append(list);
  section.append(details);
  return section;
}

function renderOptionStat(option, unit = "票") {
  const row = create(
    "div",
    option.isTop ? "stat-option is-top" : "stat-option",
  );

  if (option.isTop) {
    row.append(create("span", "top-badge", "最多"));
  }

  const head = create("div", "stat-option-head");
  const label = create("span", "stat-option-label", option.label);
  if (Number(option.variantCount) > 1) {
    label.append(
      create(
        "span",
        "group-variants",
        `${option.variantCount}種の表記`,
      ),
    );
  }

  const numbers = create("div", "stat-option-numbers");
  const count = create("span", "stat-option-count");
  count.append(create("strong", undefined, String(option.count)));
  count.append(document.createTextNode(` ${unit}`));

  const percent = create(
    "span",
    "stat-percent",
    formatPercent(option.percent),
  );

  numbers.append(count, percent);
  head.append(label, numbers);

  const bar = create("div", "stat-bar");
  const fill = document.createElement("span");
  fill.style.width = `${Math.min(100, Math.max(0, Number(option.percent) || 0))}%`;
  bar.append(fill);

  row.append(head, bar);
  return row;
}

function renderOverviewRow(question) {
  const row = document.createElement("tr");

  const qCell = create("td", "overview-q");
  qCell.append(document.createTextNode(question.text));
  if (!questionIsActive(question)) {
    qCell.append(create("span", "status-badge is-draft", "下書き"));
  }

  const typeCell = create(
    "td",
    "overview-type",
    answerTypeLabel(question.answerType),
  );
  const countCell = create(
    "td",
    "overview-count",
    `${question.answerCount} 件`,
  );

  const topCell = create("td");
  const percentCell = create("td");
  percentCell.className = "overview-percent";

  if (question.answerType === "text") {
    const topGroup = question.groups?.[0];
    if (topGroup) {
      const text = create(
        "span",
        "overview-sample",
        truncate(topGroup.label, 48),
      );
      text.title = topGroup.label;
      topCell.append(text);
      percentCell.append(
        create("strong", undefined, formatPercent(topGroup.percent)),
      );
    } else {
      topCell.append(create("span", "overview-empty", "—"));
      percentCell.append(create("span", "overview-empty", "—"));
    }
  } else {
    const topLabels = (question.topOption || []).map((option) => option.label);
    if (topLabels.length > 0) {
      const top = create("span", "overview-top-label", topLabels.join(" / "));
      topCell.append(top);
      const topCount = question.topOption[0].count;
      const percent = (topCount / question.answerCount) * 100;
      percentCell.append(create("strong", undefined, formatPercent(percent)));
    } else {
      topCell.append(create("span", "overview-empty", "—"));
      percentCell.append(create("span", "overview-empty", "—"));
    }
  }

  row.append(qCell, typeCell, countCell, topCell, percentCell);
  return row;
}

/* ------------------------------------------------------------------ */
/* 質問編集                                                            */
/* ------------------------------------------------------------------ */

async function loadQuestions(force = false) {
  if (state.questionsLoaded && !force) return;

  el.saveState.textContent = "読み込み中...";
  el.saveState.className = "save-state";

  try {
    const data = await api("/api/admin/questions");
    state.draft = deepCopy(Array.isArray(data.questions) ? data.questions : []);
    state.savedJson = JSON.stringify(state.draft);
    state.questionsLoaded = true;
    state.dirty = false;
    renderEditor();
    updateDirtyState();
  } catch (error) {
    if (error.status !== 401) {
      showToast(error.message || "質問を読み込めませんでした。");
      el.saveState.textContent = "読み込みエラー";
    }
  }
}

function renderEditor() {
  el.questionsEditor.replaceChildren();

  if (state.draft.length === 0) {
    const empty = create("div", "empty-state");
    empty.append(
      create(
        "p",
        undefined,
        "質問がまだありません。「質問を追加」から作成できます。",
      ),
    );
    el.questionsEditor.append(empty);
    return;
  }

  state.draft.forEach((question, questionIndex) => {
    el.questionsEditor.append(renderQuestionEditor(question, questionIndex));
  });
}

function renderQuestionEditor(question, questionIndex) {
  const card = create("article", "editor-question");
  card.dataset.index = String(questionIndex);

  const header = create("div", "editor-q-header");
  const titleWrap = create("div", "editor-q-title-wrap");
  const number = create("span", "editor-q-number", `QUESTION ${questionIndex + 1}`);
  const badges = create("div", "editor-badges");
  badges.append(
    create(
      "span",
      `type-badge ${question.answerType === "text" ? "is-text" : "is-choice"}`,
      answerTypeLabel(question.answerType),
    ),
  );
  if (!questionIsActive(question)) {
    badges.append(create("span", "status-badge is-draft", "下書き"));
  }
  titleWrap.append(number, badges);

  const tools = create("div", "editor-q-tools");
  tools.append(
    editorToolButton(
      "↑",
      "上へ移動",
      "move-up",
      questionIndex === 0,
    ),
    editorToolButton(
      "↓",
      "下へ移動",
      "move-down",
      questionIndex === state.draft.length - 1,
    ),
    editorToolButton("削除", "この質問を削除", "delete-question", false, "danger"),
  );
  header.append(titleWrap, tools);
  card.append(header);

  const textField = create("div", "editor-field");
  const textId = `question-${questionIndex}-text`;
  const textLabel = document.createElement("label");
  textLabel.htmlFor = textId;
  textLabel.append(document.createTextNode("質問文"));
  textLabel.append(create("span", "required-tag", "必須"));
  const textInput = document.createElement("input");
  textInput.type = "text";
  textInput.id = textId;
  textInput.dataset.field = "text";
  textInput.maxLength = 500;
  textInput.placeholder = "例：このサービスをどこで知りましたか？";
  textInput.value = question.text ?? "";
  textField.append(textLabel, textInput);

  const descField = create("div", "editor-field");
  const descId = `question-${questionIndex}-description`;
  const descLabel = document.createElement("label");
  descLabel.htmlFor = descId;
  descLabel.textContent = "補足説明（任意）";
  const descInput = document.createElement("textarea");
  descInput.id = descId;
  descInput.dataset.field = "description";
  descInput.maxLength = 1000;
  descInput.placeholder = "質問の意図や回答時の注意事項があれば入力してください";
  descInput.value = question.description ?? "";
  descField.append(descLabel, descInput);

  card.append(textField, descField);

  const settings = create("div", "editor-settings");
  settings.append(
    renderTypeField(question, questionIndex),
    renderActiveField(question, questionIndex),
  );
  card.append(settings);

  if (question.answerType === "text") {
    const placeholderField = create("div", "editor-field");
    const placeholderId = `question-${questionIndex}-answer-placeholder`;
    const placeholderLabel = document.createElement("label");
    placeholderLabel.htmlFor = placeholderId;
    placeholderLabel.textContent = "回答欄のヒント（任意）";
    const placeholderInput = document.createElement("input");
    placeholderInput.type = "text";
    placeholderInput.id = placeholderId;
    placeholderInput.dataset.field = "answerPlaceholder";
    placeholderInput.maxLength = 200;
    placeholderInput.placeholder = "例：からあげクン";
    placeholderInput.value = question.answerPlaceholder ?? "";
    placeholderField.append(placeholderLabel, placeholderInput);
    card.append(placeholderField);
  } else {
    card.append(renderOptionsEditor(question));
  }

  card.append(renderReasonEditor(question, questionIndex));
  return card;
}

function renderTypeField(question, questionIndex) {
  const field = create("div", "editor-field editor-field-inline");
  const id = `question-${questionIndex}-type`;
  const label = document.createElement("label");
  label.htmlFor = id;
  label.textContent = "回答形式";
  const select = document.createElement("select");
  select.id = id;
  select.dataset.field = "answerType";
  for (const [value, text] of [
    ["choice", "単一選択"],
    ["text", "自由記述"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    option.selected = (question.answerType || "choice") === value;
    select.append(option);
  }
  field.append(label, select);
  return field;
}

function renderActiveField(question, questionIndex) {
  const field = create("div", "editor-toggle-field");
  const id = `question-${questionIndex}-active`;
  const input = document.createElement("input");
  input.type = "checkbox";
  input.id = id;
  input.dataset.field = "active";
  input.checked = questionIsActive(question);
  const label = document.createElement("label");
  label.htmlFor = id;
  const strong = document.createElement("strong");
  strong.textContent = "公開する";
  const note = document.createElement("span");
  note.textContent = questionIsActive(question)
    ? "回答者に表示されます"
    : "下書きとして保存され、回答者には表示されません";
  label.append(strong, note);
  field.append(input, label);
  return field;
}

function renderOptionsEditor(question) {
  const optionsBlock = create("div", "editor-options");
  const heading = create("div", "editor-options-heading");
  heading.append(
    create(
      "span",
      "editor-options-label",
      questionIsActive(question) ? "選択肢（2つ以上）" : "選択肢（下書き中は空でも保存できます）",
    ),
  );
  heading.append(
    create("span", "editor-options-count", `${question.options.length}件`),
  );
  optionsBlock.append(heading);

  if (!Array.isArray(question.options)) question.options = [];

  question.options.forEach((option, optionIndex) => {
    const row = create("div", "editor-option");
    row.dataset.optionIndex = String(optionIndex);
    row.append(
      create(
        "span",
        "editor-option-index",
        String.fromCharCode(65 + (optionIndex % 26)),
      ),
    );

    const input = document.createElement("input");
    input.type = "text";
    input.dataset.field = "option";
    input.dataset.optionIndex = String(optionIndex);
    input.maxLength = 200;
    input.placeholder = `選択肢${optionIndex + 1}`;
    input.setAttribute("aria-label", `選択肢${optionIndex + 1}`);
    input.value = option.label ?? "";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-button danger";
    remove.dataset.action = "remove-option";
    remove.setAttribute("aria-label", `選択肢${optionIndex + 1}を削除`);
    remove.textContent = "×";
    remove.disabled = questionIsActive(question) && question.options.length <= 2;

    row.append(input, remove);
    optionsBlock.append(row);
  });

  if (question.options.length === 0) {
    optionsBlock.append(
      create(
        "p",
        "editor-options-empty",
        "選択肢がまだありません。下書きのまま保存し、あとから追加できます。",
      ),
    );
  }

  const addOption = document.createElement("button");
  addOption.type = "button";
  addOption.className = "add-option-button";
  addOption.dataset.action = "add-option";
  addOption.textContent = "＋ 選択肢を追加";
  optionsBlock.append(addOption);

  return optionsBlock;
}

function renderReasonEditor(question, questionIndex) {
  const block = create(
    "div",
    question.reason?.enabled ? "editor-reason is-enabled" : "editor-reason",
  );

  const header = create("div", "editor-reason-header");
  const toggleId = `question-${questionIndex}-reason-enabled`;
  const toggle = document.createElement("input");
  toggle.type = "checkbox";
  toggle.id = toggleId;
  toggle.dataset.field = "reasonEnabled";
  toggle.checked = question.reason?.enabled === true;
  const toggleLabel = document.createElement("label");
  toggleLabel.htmlFor = toggleId;
  toggleLabel.append(
    create("strong", undefined, "理由欄を表示する"),
    create("span", undefined, "回答のあとに任意・必須の自由記述欄を追加します"),
  );
  header.append(toggle, toggleLabel);
  block.append(header);

  if (question.reason?.enabled) {
    const fields = create("div", "editor-reason-fields");

    const labelField = create("div", "editor-field");
    const labelId = `question-${questionIndex}-reason-label`;
    const label = document.createElement("label");
    label.htmlFor = labelId;
    label.textContent = "理由欄の見出し";
    const labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.id = labelId;
    labelInput.dataset.field = "reasonLabel";
    labelInput.maxLength = 100;
    labelInput.placeholder = "例：選んだ理由";
    labelInput.value = question.reason.label ?? "";
    labelField.append(label, labelInput);

    const placeholderField = create("div", "editor-field");
    const placeholderId = `question-${questionIndex}-reason-placeholder`;
    const placeholderLabel = document.createElement("label");
    placeholderLabel.htmlFor = placeholderId;
    placeholderLabel.textContent = "理由欄のヒント（任意）";
    const placeholderInput = document.createElement("input");
    placeholderInput.type = "text";
    placeholderInput.id = placeholderId;
    placeholderInput.dataset.field = "reasonPlaceholder";
    placeholderInput.maxLength = 300;
    placeholderInput.placeholder = "例：選んだ理由（任意）";
    placeholderInput.value = question.reason.placeholder ?? "";
    placeholderField.append(placeholderLabel, placeholderInput);

    const requiredField = create("div", "editor-inline-toggle");
    const requiredId = `question-${questionIndex}-reason-required`;
    const required = document.createElement("input");
    required.type = "checkbox";
    required.id = requiredId;
    required.dataset.field = "reasonRequired";
    required.checked = question.reason.required === true;
    const requiredLabel = document.createElement("label");
    requiredLabel.htmlFor = requiredId;
    requiredLabel.textContent = "理由を必須にする";
    requiredField.append(required, requiredLabel);

    fields.append(labelField, placeholderField, requiredField);
    block.append(fields);
  }

  return block;
}

function editorToolButton(text, label, action, disabled, extraClass) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = extraClass
    ? `icon-button ${extraClass}`
    : "icon-button";
  button.dataset.action = action;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.textContent = text;
  button.disabled = disabled;
  return button;
}

function updateDirtyState() {
  state.dirty = JSON.stringify(state.draft) !== state.savedJson;

  el.saveQuestions.disabled = state.saving || !state.dirty;

  if (state.saving) {
    el.saveState.textContent = "保存しています...";
    el.saveState.className = "save-state";
  } else if (state.dirty) {
    el.saveState.textContent = "未保存の変更があります";
    el.saveState.className = "save-state is-dirty";
  } else {
    el.saveState.textContent = "保存済み";
    el.saveState.className = "save-state is-saved";
  }
}

function validateDraft() {
  for (let index = 0; index < state.draft.length; index += 1) {
    const question = state.draft[index];
    const active = questionIsActive(question);
    const type = question.answerType === "text" ? "text" : "choice";

    if (!question.text || !question.text.trim()) {
      showToast(`質問${index + 1}の質問文を入力してください。`);
      focusEditorField(index, "text");
      return false;
    }

    if (type === "choice") {
      const options = Array.isArray(question.options) ? question.options : [];
      if (active && options.length < 2) {
        showToast(`質問${index + 1}には選択肢を2つ以上設定してください。`);
        return false;
      }
      for (let optionIndex = 0; optionIndex < options.length; optionIndex += 1) {
        const label = options[optionIndex]?.label;
        if (!label || !label.trim()) {
          showToast(
            `質問${index + 1}の選択肢${optionIndex + 1}を入力してください。`,
          );
          const input = el.questionsEditor.querySelector(
            `.editor-question[data-index="${index}"] [data-field="option"][data-option-index="${optionIndex}"]`,
          );
          input?.focus();
          return false;
        }
      }
    }
  }
  return true;
}

function focusEditorField(questionIndex, field) {
  const input = el.questionsEditor.querySelector(
    `.editor-question[data-index="${questionIndex}"] [data-field="${field}"]`,
  );
  input?.focus();
}

async function saveQuestions() {
  if (state.saving || !state.dirty) return;

  if (!validateDraft()) return;

  if (
    state.draft.length === 0 &&
    !window.confirm("すべての質問を削除します。よろしいですか？")
  ) {
    return;
  }

  state.saving = true;
  updateDirtyState();
  el.saveQuestions.textContent = "保存中...";

  try {
    const data = await api("/api/admin/questions", {
      method: "PUT",
      body: JSON.stringify({ questions: state.draft }),
    });

    state.draft = deepCopy(Array.isArray(data.questions) ? data.questions : []);
    state.savedJson = JSON.stringify(state.draft);
    state.dirty = false;
    renderEditor();
    showToast("質問を保存しました。公開サイトに反映されました。", "success");
    loadStats({ silent: true });
  } catch (error) {
    if (error.status !== 401) {
      showToast(error.message || "質問を保存できませんでした。");
    }
  } finally {
    state.saving = false;
    el.saveQuestions.textContent = "保存する";
    updateDirtyState();
  }
}

/* ------------------------------------------------------------------ */
/* NGワード                                                            */
/* ------------------------------------------------------------------ */

async function loadNgWords() {
  if (el.ngSaveState) el.ngSaveState.textContent = "読み込み中...";

  try {
    const data = await api("/api/admin/ngwords");
    const words = Array.isArray(data?.words) ? data.words : [];
    if (el.ngInput) el.ngInput.value = words.join("\n");
    state.ngSavedText = el.ngInput ? el.ngInput.value : "";
    state.ngLoaded = true;
    state.ngDirty = false;
    updateNgDirtyState();
  } catch (error) {
    if (error.status !== 401) {
      showToast(error.message || "NGワードを読み込めませんでした。");
      if (el.ngSaveState) el.ngSaveState.textContent = "読み込みエラー";
    }
  }
}

function updateNgDirtyState() {
  const value = el.ngInput ? el.ngInput.value : "";
  state.ngDirty = value !== state.ngSavedText;

  if (el.ngSaveButton) {
    el.ngSaveButton.disabled = state.ngSaving || !state.ngDirty;
  }

  if (el.ngCount) {
    const count = value.split("\n").filter((line) => line.trim() !== "").length;
    el.ngCount.textContent = `${count}語`;
  }

  if (!el.ngSaveState) return;

  if (state.ngSaving) {
    el.ngSaveState.textContent = "保存しています...";
    el.ngSaveState.className = "save-state";
  } else if (state.ngDirty) {
    el.ngSaveState.textContent = "未保存の変更があります";
    el.ngSaveState.className = "save-state is-dirty";
  } else {
    el.ngSaveState.textContent = "保存済み";
    el.ngSaveState.className = "save-state is-saved";
  }
}

async function saveNgWords() {
  if (state.ngSaving || !state.ngDirty || !el.ngInput) return;

  const words = el.ngInput.value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  state.ngSaving = true;
  updateNgDirtyState();
  el.ngSaveButton.textContent = "保存中...";

  try {
    const data = await api("/api/admin/ngwords", {
      method: "PUT",
      body: JSON.stringify({ words }),
    });

    const saved = Array.isArray(data?.words) ? data.words : [];
    el.ngInput.value = saved.join("\n");
    state.ngSavedText = el.ngInput.value;
    state.ngDirty = false;
    showToast("NGワードを保存しました。", "success");
  } catch (error) {
    if (error.status !== 401) {
      showToast(error.message || "NGワードを保存できませんでした。");
    }
  } finally {
    state.ngSaving = false;
    el.ngSaveButton.textContent = "保存する";
    updateNgDirtyState();
  }
}

init();
