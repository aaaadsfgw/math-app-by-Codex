const api = window.mathStudyLog;
const byId = (id) => document.getElementById(id);
const question = byId("question");
const solve = byId("solve");
const clearQuestion = byId("clear-question");
const copy = byId("copy");
const shortcutKey = byId("shortcut-key");
const saveShortcut = byId("save-shortcut");
const keepInTray = byId("keep-in-tray");
const ocrStart = byId("ocr-start");
const ocrPanel = byId("ocr-panel");
const ocrForm = byId("ocr-form");
const ocrDetails = byId("ocr-details");
const ocrImage = byId("ocr-image");
const ocrDraft = byId("ocr-draft");
const ocrOriginal = byId("ocr-original");
const ocrRecalculate = byId("ocr-recalculate");
const ocrCopyAnswer = byId("ocr-copy-answer");
const ocrCopy = byId("ocr-copy");
const ocrRetry = byId("ocr-retry");
const ocrCancel = byId("ocr-cancel");
const ocrError = byId("ocr-error");
const ocrErrorGuidance = byId("ocr-error-guidance");
const ocrModel = byId("ocr-model");
const historyClear = byId("history-clear");
const historyList = byId("history-list");
const historyEmpty = byId("history-empty");
const historyStatus = byId("history-status");
const historyError = byId("history-error");
const settingsOpen = byId("settings-open");
const settingsClose = byId("settings-close");
const settingsBackdrop = byId("settings-backdrop");
const settingsDialog = byId("settings-dialog");
const settingsAlertDot = byId("settings-alert-dot");
const appStatusPill = byId("app-status-pill");
const quickShortcutChip = byId("quick-shortcut-chip");
const ocrShortcutChip = byId("ocr-shortcut-chip");
const emptyStage = byId("empty-stage");
const calcStageSection = byId("calc-stage-section");

let resultId;
let savedKey;
let saving = false;
let previewId;
let previewText = "";
let previewImage = "";
let canActOnPreview = false;
let calcBusy = false;
let selectedHistoryId = null;
let viewedHistoryId = null;
let lastState = null;
let dismissedOcr = false;
let lastOcrSignature = "";
let lastDisplayedKey = "";
let copiedHistoryId = null;
let copiedHistoryTimer = null;
const copyTimers = new WeakMap();

const resultKinds = {
  exact: "検証済み",
  approximate: "検証済み · 近似値",
  conditional: "検証済み · 条件付き",
};
const sourceLabels = {
  manual: "手入力",
  shortcut: "ショートカット",
  ocr: "OCR",
};
const stepTypeLabels = {
  input: "入力",
  strategy: "方針",
  constraint: "条件",
  rule: "規則",
  transformation: "変形",
  "guided-transformation": "変形",
  verification: "検算",
  conclusion: "結論",
  result: "結果",
  answer: "結果",
};

for (const key of "ABCDEFGHIJKLMNOPQRSTUVWYZ") {
  shortcutKey.add(new Option(key, key));
}

function autoResizeQuestion() {
  question.style.height = "auto";
  const maxHeight = 112;
  question.style.height = `${Math.min(question.scrollHeight, maxHeight)}px`;
}

function updateQuestionControls() {
  const hasText = question.value.length > 0;
  clearQuestion.hidden = !hasText;
  clearQuestion.disabled = calcBusy || !hasText;
  autoResizeQuestion();
}

function openSettings() {
  settingsBackdrop.hidden = false;
  settingsOpen.setAttribute("aria-expanded", "true");
  settingsClose.focus();
}

function closeSettings() {
  if (settingsBackdrop.hidden) return;
  settingsBackdrop.hidden = true;
  settingsOpen.setAttribute("aria-expanded", "false");
  settingsOpen.focus();
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function flashButtonCopied(button, defaultText) {
  if (!button) return;
  clearTimeout(copyTimers.get(button));
  button.textContent = "✓ コピー済み";
  button.classList.add("is-copied");
  copyTimers.set(button, setTimeout(() => {
    button.textContent = defaultText;
    button.classList.remove("is-copied");
  }, 1600));
}

function flashHistoryCopied(id) {
  clearTimeout(copiedHistoryTimer);
  copiedHistoryId = id;
  copiedHistoryTimer = setTimeout(() => {
    copiedHistoryId = null;
    if (lastState) render(lastState);
  }, 1600);
}

function renderList(element, entries) {
  element.replaceChildren(...(entries ?? []).map((entry) => {
    const item = document.createElement("li");
    item.textContent = entry;
    return item;
  }));
  element.hidden = !element.childElementCount;
}

function span(className, text = "") {
  const el = document.createElement("span");
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function hasRichMath(node) {
  if (!node || typeof node !== "object") return false;
  if (node.type === "frac" || node.type === "sqrt" || node.type === "sup"
    || node.type === "sub" || node.type === "sym") {
    return true;
  }
  if (Array.isArray(node.lines)) return node.lines.some(hasRichMath);
  if (Array.isArray(node.children)) return node.children.some(hasRichMath);
  return hasRichMath(node.body) || hasRichMath(node.num) || hasRichMath(node.den)
    || hasRichMath(node.base) || hasRichMath(node.exp) || hasRichMath(node.sub);
}

function renderMathNode(node) {
  if (!node || typeof node !== "object") return document.createTextNode("");
  switch (node.type) {
    case "row": {
      const container = span("math-row");
      for (const child of node.children ?? []) container.append(renderMathNode(child));
      return container;
    }
    case "cond": {
      const container = span("math-cond");
      for (const child of node.children ?? []) container.append(renderMathNode(child));
      return container;
    }
    case "num": return span("math-num", node.value);
    case "var": return span("math-var", node.value);
    case "fn": return span("math-fn", node.value);
    case "sym": return span("math-sym", node.value);
    case "op": return span("math-op", node.value);
    case "sep": return span("math-sep", node.value === "," ? ", " : `${node.value} `);
    case "space": return span("math-space", " ");
    case "text": return span("math-text", node.value);
    case "unary": {
      const container = span("math-unary");
      container.append(span("math-unary-op", node.op), renderMathNode(node.body));
      return container;
    }
    case "frac": {
      const frac = span("math-frac");
      const num = span("math-frac-num");
      num.append(renderMathNode(node.num));
      const den = span("math-frac-den");
      den.append(renderMathNode(node.den));
      frac.append(num, den);
      return frac;
    }
    case "sqrt": {
      const wrap = span("math-sqrt");
      const body = span("math-radicand");
      body.append(renderMathNode(node.body));
      wrap.append(span("math-sqrt-sign", "√"), body);
      return wrap;
    }
    case "sup": {
      const wrap = span("math-script");
      const sup = document.createElement("sup");
      sup.className = "math-sup";
      sup.append(renderMathNode(node.exp));
      wrap.append(renderMathNode(node.base), sup);
      return wrap;
    }
    case "sub": {
      const wrap = span("math-script");
      const sub = document.createElement("sub");
      sub.className = "math-sub";
      sub.append(renderMathNode(node.sub));
      wrap.append(renderMathNode(node.base), sub);
      return wrap;
    }
    case "paren": {
      const wrap = span("math-paren");
      wrap.append(span("math-delim", node.open), renderMathNode(node.body), span("math-delim", node.close));
      return wrap;
    }
    default:
      return document.createTextNode("");
  }
}

function renderMathDisplay(container, displayTree, fallbackText, rawElement = null) {
  const text = fallbackText ?? "";
  container.replaceChildren();
  if (!text) {
    container.removeAttribute("aria-label");
    if (rawElement) {
      rawElement.textContent = "";
      rawElement.hidden = true;
    }
    return;
  }
  container.setAttribute("aria-label", text);
  if (displayTree?.type === "lines" && Array.isArray(displayTree.lines) && displayTree.lines.length) {
    for (const line of displayTree.lines) {
      const lineEl = document.createElement("div");
      lineEl.className = "math-line";
      lineEl.append(renderMathNode(line));
      container.append(lineEl);
    }
  } else {
    container.textContent = text;
  }
  if (rawElement) {
    const showRaw = hasRichMath(displayTree) || /[*^/]/.test(text);
    rawElement.textContent = showRaw ? text : "";
    rawElement.hidden = !showRaw;
  }
}

function renderApprox(element, answer, approximateAnswer) {
  const approx = typeof approximateAnswer === "string" ? approximateAnswer.trim() : "";
  const cleanAnswer = typeof answer === "string" ? answer.trim() : "";
  const show = Boolean(approx) && !cleanAnswer.includes(approx);
  element.textContent = show ? (approx.includes("≈") ? approx : `≈ ${approx}`) : "";
  element.hidden = !show;
}

function formatVerifiedHeader(result) {
  if (!result) return "";
  const base = resultKinds[result.kind] ?? "検証済み";
  const category = typeof result.category === "string" ? result.category.trim() : "";
  return category ? `✓ ${base} · ${category}` : `✓ ${base}`;
}

function renderProcessContent(container, result) {
  container.replaceChildren();
  if (!result) return;
  const steps = Array.isArray(result.steps) ? result.steps : [];
  const verification = typeof result.verification === "string" ? result.verification.trim() : "";

  if (steps.length) {
    const list = document.createElement("ol");
    list.className = "process-steps";
    steps.forEach((step, index) => {
      const item = document.createElement("li");
      item.className = "process-step";
      const idx = span("process-step-index", `${index + 1}.`);
      const body = document.createElement("div");
      body.className = "process-step-content";

      if (step.content) {
        const mathEl = document.createElement("div");
        mathEl.className = "process-step-math";
        renderMathDisplay(mathEl, step.contentDisplay, step.content);
        body.append(mathEl);
      }
      if (step.explanation) {
        const note = document.createElement("p");
        note.className = "process-step-note";
        note.textContent = step.explanation;
        body.append(note);
      }
      const tag = span(`process-step-tag type-${step.type}`, stepTypeLabels[step.type] ?? "");
      item.append(idx, body);
      if (tag.textContent) item.append(tag);
      list.append(item);
    });
    container.append(list);
  }

  if (verification) {
    const line = document.createElement("p");
    line.className = "verification-line";
    line.textContent = `✓ ${verification}`;
    container.append(line);
  }
}

function renderProcessDetails(detailsEl, summaryEl, bodyEl, result, resetOpen) {
  const steps = Array.isArray(result?.steps) ? result.steps : [];
  const verification = typeof result?.verification === "string" ? result.verification.trim() : "";
  const hasProcess = steps.length > 0 || Boolean(verification);
  detailsEl.hidden = !hasProcess;
  if (!hasProcess) {
    bodyEl.replaceChildren();
    return;
  }
  if (resetOpen) detailsEl.open = true;
  summaryEl.textContent = steps.length
    ? `計算過程・検算 (${steps.length})`
    : "検算の根拠";
  renderProcessContent(bodyEl, result);
}

function renderErrorGuidance(container, guidance, onInsertExample) {
  container.replaceChildren();
  if (!guidance) {
    container.hidden = true;
    return;
  }
  const title = document.createElement("p");
  title.className = "guidance-title";
  title.textContent = guidance.title;
  const hint = document.createElement("p");
  hint.className = "guidance-hint";
  hint.textContent = guidance.hint;
  container.append(title, hint);

  if (Array.isArray(guidance.examples) && guidance.examples.length) {
    const list = document.createElement("div");
    list.className = "example-chips";
    for (const item of guidance.examples) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "example-chip";
      button.append(
        span("example-chip-label", item.label),
        span("example-chip-value mono", item.value),
      );
      button.addEventListener("click", () => onInsertExample(item.value));
      list.append(button);
    }
    container.append(list);
  }
  container.hidden = false;
}

function formatTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function updateStatusPill(calculation, ocr) {
  let label = "準備完了";
  let stateClass = "state-ready";
  if (ocr.phase === "selecting") {
    label = "範囲選択中";
    stateClass = "state-working";
  } else if (ocr.phase === "recognizing") {
    label = "認識中";
    stateClass = "state-working";
  } else if (ocr.phase === "calculating") {
    label = "OCR計算中";
    stateClass = "state-working";
  } else if (ocr.phase === "review" || ocr.phase === "error" || ocr.phase === "calculation-error") {
    label = "確認";
    stateClass = "state-warn";
  } else if (calculation.phase === "starting") {
    label = "準備中";
    stateClass = "state-working";
  } else if (calculation.phase === "working") {
    label = "計算中";
    stateClass = "state-working";
  } else if (calculation.phase === "error") {
    label = "エラー";
    stateClass = "state-warn";
  }
  appStatusPill.textContent = label;
  appStatusPill.className = `live-dot ${stateClass}`;
}

function renderHistory(entries, statusText, errorText, actionsDisabled) {
  const items = Array.isArray(entries) ? entries : [];
  if (!items.some((entry) => entry.id === selectedHistoryId)) {
    selectedHistoryId = items[0]?.id ?? null;
  }
  if (viewedHistoryId !== null && !items.some((entry) => entry.id === viewedHistoryId)) {
    viewedHistoryId = null;
  }
  historyClear.disabled = actionsDisabled || items.length === 0;
  historyStatus.textContent = statusText || "";
  historyStatus.hidden = !statusText;
  showError(historyError, errorText || "");
  historyEmpty.hidden = items.length > 0;
  historyList.hidden = items.length === 0;

  historyList.replaceChildren(...items.map((entry, index) => {
    const active = entry.id === selectedHistoryId;
    const isCopied = entry.id === copiedHistoryId;
    const li = document.createElement("li");
    li.className = `history-item${active ? " is-active" : ""}`;

    const meta = document.createElement("div");
    meta.className = "history-meta";
    const leftMeta = document.createElement("div");
    leftMeta.className = "history-meta-left";
    leftMeta.append(
      span("history-rank", `${index + 1}`),
      span(`history-tag source-${entry.source}`, sourceLabels[entry.source] ?? entry.source),
    );
    const time = span("history-time", formatTime(entry.createdAt));
    meta.append(leftMeta, time);
    li.append(meta);

    if (entry.question) {
      const qEl = document.createElement("div");
      qEl.className = "history-question mono";
      qEl.textContent = entry.question;
      li.append(qEl);
    }

    const ansRow = document.createElement("div");
    ansRow.className = "history-answer-row";
    ansRow.append(span("history-arrow", "→"));
    const ansWrap = document.createElement("div");
    ansWrap.className = "history-answer";
    renderMathDisplay(ansWrap, entry.answerDisplay, entry.answer);
    ansRow.append(ansWrap);
    li.append(ansRow);

    const actions = document.createElement("div");
    actions.className = "history-actions";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = `history-action-btn${isCopied ? " is-copied" : ""}`;
    copyBtn.textContent = isCopied ? "✓ コピー済み" : "コピー";
    copyBtn.disabled = actionsDisabled;
    copyBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      selectedHistoryId = entry.id;
      void invoke(() => api.copyHistory(entry.id), historyError, (state) => {
        if (!state.historyError) {
          flashHistoryCopied(entry.id);
          render(state);
        }
      });
    });

    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.className = "history-action-btn";
    loadBtn.textContent = "入力へ";
    loadBtn.disabled = !entry.question;
    loadBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      selectedHistoryId = entry.id;
      viewedHistoryId = entry.id;
      dismissedOcr = true;
      question.value = entry.question;
      updateQuestionControls();
      question.focus();
      if (lastState) render(lastState);
    });

    actions.append(copyBtn, loadBtn);
    li.append(actions);

    li.addEventListener("click", () => {
      selectedHistoryId = entry.id;
      viewedHistoryId = entry.id;
      dismissedOcr = true;
      if (entry.question) {
        question.value = entry.question;
        updateQuestionControls();
      }
      if (lastState) render(lastState);
    });
    return li;
  }));
}

function updateOcrDraftButtons() {
  const disabled = !canActOnPreview || !ocrDraft.value.trim();
  ocrRecalculate.disabled = disabled;
  ocrCopy.disabled = disabled;
  ocrCopyAnswer.disabled = !canActOnPreview || ocrCopyAnswer.hidden || ocrDraft.value !== previewText;
}

function renderOcr(ocr, mathBusy, blocked) {
  const { phase, message, preview, guidance } = ocr;
  const processing = phase === "selecting" || phase === "recognizing" || phase === "calculating";
  const failed = phase === "error" || phase === "calculation-error";
  const nextText = preview?.text ?? "";
  const isNewPreview = previewId !== preview?.id;
  const ocrSignature = `${phase}:${preview?.id ?? ""}:${message ?? ""}`;

  if (ocrSignature !== lastOcrSignature) {
    lastOcrSignature = ocrSignature;
    if (processing || preview || failed) {
      dismissedOcr = false;
      viewedHistoryId = null;
    }
  }

  if (isNewPreview) {
    ocrDraft.value = nextText;
    ocrOriginal.open = false;
    ocrDetails.open = false;
  } else if (nextText !== previewText && ocrDraft.value === previewText) {
    ocrDraft.value = nextText;
  }
  previewId = preview?.id;
  previewText = nextText;

  const hasOcrContent = processing || !!preview || failed || (phase !== "idle" && Boolean(message));
  const showPanel = hasOcrContent && (processing || !dismissedOcr);
  ocrPanel.hidden = !showPanel;

  const imageUrl = preview?.imageUrl?.startsWith("data:image/png;base64,") ? preview.imageUrl : "";
  if (imageUrl !== previewImage) {
    if (imageUrl) ocrImage.src = imageUrl;
    else ocrImage.removeAttribute("src");
    previewImage = imageUrl;
  }
  ocrImage.hidden = !imageUrl;

  const modelName = preview?.model === "pix2text" ? "Pix2Text" : "IBEM";
  byId("ocr-model-used").textContent = preview?.model ? modelName : "";
  byId("ocr-model-used").hidden = !preview?.model;
  byId("ocr-fields").hidden = !preview?.model;
  byId("ocr-label").textContent = preview?.label || "—";
  byId("ocr-instruction").textContent = preview?.instruction || "—";
  byId("ocr-formula").textContent = preview?.formula || "—";
  renderList(byId("ocr-warnings"), preview?.warnings);
  const rawText = preview?.rawFormula ?? "";
  ocrOriginal.hidden = !rawText;
  byId("ocr-raw-title").textContent = preview?.model === "pix2text" ? "認識したLaTeX" : "認識したTypst";
  byId("ocr-raw").textContent = rawText;

  const result = preview?.result;
  byId("ocr-result").hidden = !result;
  renderMathDisplay(byId("ocr-answer"), result?.answerDisplay, result?.answer ?? "", byId("ocr-answer-raw"));
  renderApprox(byId("ocr-approx"), result?.answer, result?.approximateAnswer);
  byId("ocr-result-kind").textContent = formatVerifiedHeader(result);
  renderList(byId("ocr-conditions"), result?.conditions);
  renderProcessDetails(
    byId("ocr-process"),
    byId("ocr-process-summary"),
    byId("ocr-process-body"),
    result,
    isNewPreview,
  );
  byId("ocr-submission").hidden = !preview?.submittedText;
  byId("ocr-submitted").textContent = preview?.submittedText ?? "";

  ocrForm.hidden = !preview;
  canActOnPreview = !!preview && !processing && !mathBusy && !blocked;
  ocrDraft.disabled = processing;
  ocrCopyAnswer.hidden = !result;
  updateOcrDraftButtons();
  ocrRetry.disabled = !canActOnPreview || !imageUrl;
  ocrCancel.hidden = !processing && !preview;
  ocrCancel.textContent = processing || phase === "review" ? "キャンセル" : "閉じる";
  const status = byId("ocr-status");
  status.textContent = failed ? "" : message;
  status.hidden = !status.textContent;
  showError(ocrError, failed ? message : "");
  renderErrorGuidance(ocrErrorGuidance, failed ? guidance : null, (value) => {
    if (!ocrForm.hidden && !ocrDraft.disabled) {
      ocrDraft.value = value;
      updateOcrDraftButtons();
      ocrDraft.focus();
    } else {
      question.value = value;
      updateQuestionControls();
      question.focus();
    }
  });
  return showPanel;
}

function render(state) {
  lastState = state;
  const { calculation, preferences, activeKey, settingsError,
    ocr, ocrAvailable, ocrShortcutActive, ocrShortcutError, calculationBlocked, pix2textAvailable,
    history, historyStatus: nextHistoryStatus, historyError: nextHistoryError } = state;
  const { phase, message, result, guidance } = calculation;
  const busy = phase === "starting" || phase === "working";
  calcBusy = busy || calculationBlocked;
  const isNewResult = resultId !== result?.id;
  if (isNewResult || phase === "working" || phase === "error") {
    viewedHistoryId = null;
  }
  resultId = result?.id;

  const ocrVisible = renderOcr(ocr, busy, calculationBlocked);
  const items = Array.isArray(history) ? history : [];
  const viewedHistory = viewedHistoryId !== null
    ? items.find((entry) => entry.id === viewedHistoryId) ?? null
    : null;
  const displayedResult = viewedHistory ?? result;
  const displayedKey = viewedHistory ? `h:${viewedHistory.id}` : `r:${result?.id ?? ""}`;
  const isNewDisplayed = displayedKey !== lastDisplayedKey;
  lastDisplayedKey = displayedKey;
  const showingError = !viewedHistory && phase === "error";

  solve.disabled = calcBusy;
  copy.disabled = calcBusy || !displayedResult;
  ocrStart.disabled = !ocrAvailable || calcBusy;
  updateQuestionControls();
  updateStatusPill(calculation, ocr);
  const statusEl = byId("status");
  const showStatus = !viewedHistory && (
    phase === "starting" || phase === "working"
    || (phase === "success" && message.includes("クリップボード"))
  );
  statusEl.textContent = showStatus ? message : "";
  statusEl.hidden = !showStatus;

  showError(byId("error"), showingError ? message : "");
  renderErrorGuidance(byId("error-guidance"), showingError ? guidance : null, (value) => {
    question.value = value;
    updateQuestionControls();
    question.focus();
  });

  byId("result").hidden = !displayedResult;
  renderMathDisplay(
    byId("answer"),
    displayedResult?.answerDisplay,
    displayedResult?.answer ?? "",
    byId("answer-raw"),
  );
  renderApprox(byId("answer-approx"), displayedResult?.answer, displayedResult?.approximateAnswer);
  byId("result-kind").textContent = formatVerifiedHeader(displayedResult);
  renderList(byId("conditions"), displayedResult?.conditions);
  renderProcessDetails(
    byId("calc-process"),
    byId("calc-process-summary"),
    byId("calc-process-body"),
    displayedResult,
    isNewDisplayed,
  );

  const hasCalcContent = Boolean(displayedResult) || showingError || showStatus;
  emptyStage.hidden = hasCalcContent || ocrVisible;
  calcStageSection.hidden = ocrVisible;

  if (savedKey !== preferences.shortcutKey || saving) shortcutKey.value = preferences.shortcutKey;
  savedKey = preferences.shortcutKey;
  keepInTray.checked = preferences.keepInTray;
  shortcutKey.disabled = saving;
  saveShortcut.disabled = saving;
  keepInTray.disabled = saving;
  ocrModel.value = preferences.ocrModel;
  ocrModel.options[0].textContent = pix2textAvailable ? "自動（Pix2Text）" : "自動（IBEM）";
  ocrModel.disabled = saving || calculationBlocked;
  byId("ocr-model-hint").hidden = pix2textAvailable;

  byId("shortcut-status").textContent = activeKey
    ? `Ctrl+Shift+${activeKey} · クリップボード計算が有効`
    : `Ctrl+Shift+${savedKey} · 未登録（他のアプリと競合）`;
  quickShortcutChip.textContent = `Ctrl+Shift+${activeKey || savedKey}`;
  quickShortcutChip.classList.toggle("is-warn", !activeKey);
  ocrShortcutChip.classList.toggle("is-warn", !ocrShortcutActive && Boolean(ocrShortcutError));

  showError(byId("settings-error"), settingsError);
  byId("ocr-shortcut-hint").hidden = !ocrShortcutActive;
  showError(byId("ocr-shortcut-error"), ocrShortcutError);
  settingsAlertDot.hidden = !settingsError && !ocrShortcutError && Boolean(activeKey);

  if (isNewResult && items.length && viewedHistoryId === null) {
    selectedHistoryId = items[0].id;
  }
  renderHistory(items, nextHistoryStatus, nextHistoryError, calcBusy);
}

async function invoke(action, errorElement, onSuccess = null) {
  try {
    const nextState = await action();
    render(nextState);
    if (onSuccess) onSuccess(nextState);
  } catch {
    showError(errorElement, "操作を送信できませんでした。");
  }
}

async function save(action) {
  saving = true;
  shortcutKey.disabled = saveShortcut.disabled = keepInTray.disabled = ocrModel.disabled = true;
  try {
    const state = await action();
    if (state.settingsError) shortcutKey.value = state.preferences.shortcutKey;
    saving = false;
    render(state);
  } catch {
    saving = false;
    shortcutKey.disabled = saveShortcut.disabled = keepInTray.disabled = ocrModel.disabled = false;
    showError(byId("settings-error"), "設定を送信できませんでした。");
  }
}

settingsOpen.addEventListener("click", openSettings);
settingsClose.addEventListener("click", closeSettings);
settingsBackdrop.addEventListener("click", (event) => {
  if (event.target === settingsBackdrop) closeSettings();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !settingsBackdrop.hidden) {
    event.preventDefault();
    closeSettings();
  }
});

function submitManualSolve() {
  if (solve.disabled) return;
  viewedHistoryId = null;
  dismissedOcr = true;
  void invoke(() => api.solve(question.value), byId("error"));
}

for (const button of document.querySelectorAll(".sample-pill")) {
  button.addEventListener("click", () => {
    question.value = button.dataset.sample || "";
    updateQuestionControls();
    submitManualSolve();
  });
}

ocrStart.addEventListener("click", () => {
  dismissedOcr = false;
  viewedHistoryId = null;
  void invoke(api.startOcr, ocrError);
});
question.addEventListener("input", updateQuestionControls);
question.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    submitManualSolve();
  }
});
clearQuestion.addEventListener("click", () => {
  question.value = "";
  updateQuestionControls();
  question.focus();
});
byId("solve-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitManualSolve();
});
copy.addEventListener("click", () => {
  if (viewedHistoryId !== null) {
    const id = viewedHistoryId;
    void invoke(() => api.copyHistory(id), byId("error"), (state) => {
      if (!state.historyError) flashButtonCopied(copy, "コピー");
    });
    return;
  }
  void invoke(() => api.copy(resultId), byId("error"), (state) => {
    if (state.calculation?.phase !== "error") flashButtonCopied(copy, "コピー");
  });
});
historyClear.addEventListener("click", () => {
  viewedHistoryId = null;
  void invoke(api.clearHistory, historyError);
});
ocrDraft.addEventListener("input", updateOcrDraftButtons);
ocrForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!ocrRecalculate.disabled) void invoke(() => api.recalculateOcr(previewId, ocrDraft.value), ocrError);
});
ocrCopyAnswer.addEventListener("click", () => {
  void invoke(() => api.copyOcrAnswer(previewId), ocrError, (state) => {
    if (state.ocr?.phase === "copied") flashButtonCopied(ocrCopyAnswer, "コピー");
  });
});
ocrCopy.addEventListener("click", () => {
  void invoke(() => api.copyOcr(previewId, ocrDraft.value), ocrError, (state) => {
    if (state.ocr?.message?.includes("問題文をクリップボードにコピー")) {
      flashButtonCopied(ocrCopy, "問題文をコピー");
    }
  });
});
ocrRetry.addEventListener("click", () => void invoke(() => api.retryOcr(previewId), ocrError));
ocrCancel.addEventListener("click", () => void invoke(api.cancelOcr, ocrError));
byId("shortcut-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void save(() => api.setShortcutKey(shortcutKey.value));
});
keepInTray.addEventListener("change", () => void save(() => api.setKeepInTray(keepInTray.checked)));
ocrModel.addEventListener("change", () => void save(() => api.setOcrModel(ocrModel.value)));

api.onState(render);
void invoke(api.getState, byId("error"));
