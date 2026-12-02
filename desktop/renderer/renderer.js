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
const historyCountBadge = byId("history-count-badge");
const settingsAlertDot = byId("settings-alert-dot");
const appStatusPill = byId("app-status-pill");
const quickShortcutChip = byId("quick-shortcut-chip");
const tabButtons = [...document.querySelectorAll(".tab-button")];
const tabPanels = {
  calc: byId("panel-calc"),
  history: byId("panel-history"),
  settings: byId("panel-settings"),
};

let activeTab = "calc";
let resultId;
let savedKey;
let saving = false;
let previewId;
let previewText = "";
let previewImage = "";
let lastOcrPhase = "idle";
let canActOnPreview = false;
let calcBusy = false;
const openHistoryProcessIds = new Set();

const resultKinds = {
  exact: "検証済み",
  approximate: "検証済み · 近似値",
  conditional: "検証済み · 条件付き",
};
const sourceLabels = {
  manual: "手入力",
  shortcut: "ショートカット",
  ocr: "画像OCR",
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

function selectTab(name, { focusTab = false } = {}) {
  if (!(name in tabPanels)) return;
  activeTab = name;
  for (const button of tabButtons) {
    const selected = button.dataset.tab === name;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected && focusTab) button.focus();
  }
  for (const [key, panel] of Object.entries(tabPanels)) {
    panel.hidden = key !== name;
  }
}

function updateQuestionControls() {
  const hasText = question.value.length > 0;
  clearQuestion.disabled = calcBusy || !hasText;
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = !message;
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
    rawElement.textContent = showRaw ? `コピー用テキスト: ${text}` : "";
    rawElement.hidden = !showRaw;
  }
}

function renderApprox(element, answer, approximateAnswer) {
  const approx = typeof approximateAnswer === "string" ? approximateAnswer.trim() : "";
  const cleanAnswer = typeof answer === "string" ? answer.trim() : "";
  const show = Boolean(approx) && !cleanAnswer.includes(approx);
  element.textContent = show ? `近似値: ${approx}` : "";
  element.hidden = !show;
}

function renderProcessContent(container, result) {
  container.replaceChildren();
  if (!result) return;
  const steps = Array.isArray(result.steps) ? result.steps : [];
  const verification = typeof result.verification === "string" ? result.verification.trim() : "";
  const category = typeof result.category === "string" ? result.category.trim() : "";

  if (category) {
    const catEl = document.createElement("p");
    catEl.className = "process-category muted";
    catEl.textContent = `分類: ${category}`;
    container.append(catEl);
  }

  if (steps.length) {
    const list = document.createElement("ol");
    list.className = "process-steps";
    steps.forEach((step, index) => {
      const item = document.createElement("li");
      item.className = "process-step";

      const head = document.createElement("div");
      head.className = "process-step-head";
      head.append(
        span("process-step-index", `${index + 1}`),
        span(`process-step-badge type-${step.type}`, stepTypeLabels[step.type] ?? "過程"),
      );
      item.append(head);

      if (step.content) {
        const mathEl = document.createElement("div");
        mathEl.className = "process-step-math";
        renderMathDisplay(mathEl, step.contentDisplay, step.content);
        item.append(mathEl);
      }
      if (step.explanation) {
        const note = document.createElement("p");
        note.className = "process-step-note muted";
        note.textContent = step.explanation;
        item.append(note);
      }
      list.append(item);
    });
    container.append(list);
  }

  if (verification) {
    const box = document.createElement("div");
    box.className = "verification-box";
    const heading = document.createElement("p");
    heading.className = "verification-title";
    heading.textContent = "✓ 検算の根拠";
    const detail = document.createElement("p");
    detail.className = "verification-text";
    detail.textContent = verification;
    box.append(heading, detail);
    container.append(box);
  }
}

function renderProcessDetails(detailsEl, summaryEl, bodyEl, result, resetOpen) {
  const steps = Array.isArray(result?.steps) ? result.steps : [];
  const verification = typeof result?.verification === "string" ? result.verification.trim() : "";
  const hasProcess = steps.length > 0 || Boolean(verification);
  detailsEl.hidden = !hasProcess;
  if (!hasProcess) {
    detailsEl.open = false;
    bodyEl.replaceChildren();
    return;
  }
  if (resetOpen) detailsEl.open = false;
  summaryEl.textContent = steps.length
    ? `計算過程と検算の根拠を見る（${steps.length}ステップ）`
    : "検算の根拠を見る";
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
    const label = document.createElement("p");
    label.className = "guidance-examples-label muted";
    label.textContent = "入力例（クリックで入力欄にセット）:";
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
    container.append(label, list);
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
    label = "画像認識中";
    stateClass = "state-working";
  } else if (ocr.phase === "calculating") {
    label = "OCR計算中";
    stateClass = "state-working";
  } else if (ocr.phase === "review" || ocr.phase === "error" || ocr.phase === "calculation-error") {
    label = "確認が必要";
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
  appStatusPill.className = `status-pill ${stateClass}`;
}

function renderHistory(entries, statusText, errorText, actionsDisabled) {
  const items = Array.isArray(entries) ? entries : [];
  historyCountBadge.textContent = String(items.length);
  historyCountBadge.hidden = items.length === 0;
  historyClear.disabled = actionsDisabled || items.length === 0;
  historyStatus.textContent = statusText || "";
  historyStatus.hidden = !statusText;
  showError(historyError, errorText || "");
  historyEmpty.hidden = items.length > 0;
  historyList.hidden = items.length === 0;
  historyList.replaceChildren(...items.map((entry) => {
    const li = document.createElement("li");
    li.className = "history-item";

    const meta = document.createElement("div");
    meta.className = "history-meta";
    const badge = span(`history-badge source-${entry.source}`, sourceLabels[entry.source] ?? entry.source);
    const time = span("history-time muted", formatTime(entry.createdAt));
    meta.append(badge, time);
    li.append(meta);

    if (entry.question) {
      const qEl = document.createElement("div");
      qEl.className = "history-question mono";
      qEl.textContent = entry.question;
      li.append(qEl);
    }

    const ansWrap = document.createElement("div");
    ansWrap.className = "history-answer math-box compact";
    renderMathDisplay(ansWrap, entry.answerDisplay, entry.answer);
    li.append(ansWrap);

    if (Array.isArray(entry.conditions) && entry.conditions.length) {
      const condEl = document.createElement("p");
      condEl.className = "history-conditions muted";
      condEl.textContent = `条件: ${entry.conditions.join("、")}`;
      li.append(condEl);
    }

    const hasSteps = Array.isArray(entry.steps) && entry.steps.length > 0;
    const hasVerification = typeof entry.verification === "string" && entry.verification.trim().length > 0;
    if (hasSteps || hasVerification) {
      const details = document.createElement("details");
      details.className = "process-details compact";
      details.open = openHistoryProcessIds.has(entry.id);
      details.addEventListener("toggle", () => {
        if (details.open) openHistoryProcessIds.add(entry.id);
        else openHistoryProcessIds.delete(entry.id);
      });
      const summary = document.createElement("summary");
      summary.textContent = hasSteps
        ? `計算過程と検算の根拠（${entry.steps.length}ステップ）`
        : "検算の根拠を見る";
      const body = document.createElement("div");
      body.className = "process-body";
      renderProcessContent(body, entry);
      details.append(summary, body);
      li.append(details);
    }

    const actions = document.createElement("div");
    actions.className = "history-actions";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "解答をコピー";
    copyBtn.disabled = actionsDisabled;
    copyBtn.addEventListener("click", () => void invoke(() => api.copyHistory(entry.id), historyError));

    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.textContent = "入力欄へ読み込む";
    loadBtn.disabled = !entry.question;
    loadBtn.addEventListener("click", () => {
      question.value = entry.question;
      updateQuestionControls();
      selectTab("calc");
      question.focus();
    });

    actions.append(copyBtn, loadBtn);
    li.append(actions);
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
  if (isNewPreview) {
    ocrDraft.value = nextText;
    ocrOriginal.open = false;
    ocrDetails.open = false;
    if (preview && activeTab !== "calc") selectTab("calc");
  } else if (nextText !== previewText && ocrDraft.value === previewText) {
    ocrDraft.value = nextText;
  }
  if (phase !== lastOcrPhase && (processing || phase === "review" || failed)) {
    if (activeTab !== "calc") selectTab("calc");
  }
  previewId = preview?.id;
  previewText = nextText;
  lastOcrPhase = phase;

  const showPanel = processing || !!preview || failed || (phase !== "idle" && Boolean(message));
  ocrPanel.hidden = !showPanel;

  const imageUrl = preview?.imageUrl?.startsWith("data:image/png;base64,") ? preview.imageUrl : "";
  if (imageUrl !== previewImage) {
    if (imageUrl) ocrImage.src = imageUrl;
    else ocrImage.removeAttribute("src");
    previewImage = imageUrl;
  }
  ocrImage.hidden = !imageUrl;

  const modelName = preview?.model === "pix2text" ? "Pix2Text MFR 1.5" : "IBEM";
  byId("ocr-model-used").textContent = preview?.model ? `使用モデル: ${modelName}` : "";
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
  byId("ocr-result-kind").textContent = result ? (resultKinds[result.kind] ?? "検証済み") : "";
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
}

function render({ calculation, preferences, activeKey, settingsError,
  ocr, ocrAvailable, ocrShortcutActive, ocrShortcutError, calculationBlocked, pix2textAvailable,
  history, historyStatus: nextHistoryStatus, historyError: nextHistoryError }) {
  const { phase, message, result, guidance } = calculation;
  const busy = phase === "starting" || phase === "working";
  calcBusy = busy || calculationBlocked;
  const isNewResult = resultId !== result?.id;
  resultId = result?.id;
  solve.disabled = calcBusy;
  copy.disabled = calcBusy || !result;
  ocrStart.disabled = !ocrAvailable || calcBusy;
  updateQuestionControls();
  updateStatusPill(calculation, ocr);

  byId("status").textContent = phase === "error" ? "操作を完了できませんでした。" : message;
  showError(byId("error"), phase === "error" ? message : "");
  renderErrorGuidance(byId("error-guidance"), phase === "error" ? guidance : null, (value) => {
    question.value = value;
    updateQuestionControls();
    question.focus();
  });
  byId("result").hidden = !result;
  renderMathDisplay(byId("answer"), result?.answerDisplay, result?.answer ?? "", byId("answer-raw"));
  renderApprox(byId("answer-approx"), result?.answer, result?.approximateAnswer);
  byId("result-kind").textContent = resultKinds[result?.kind] ?? "検証済み";
  renderList(byId("conditions"), result?.conditions);
  renderProcessDetails(
    byId("calc-process"),
    byId("calc-process-summary"),
    byId("calc-process-body"),
    result,
    isNewResult,
  );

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

  const shortcutLabel = activeKey
    ? `Ctrl+Shift+${activeKey} · クリップボード計算`
    : `Ctrl+Shift+${savedKey} · 未登録`;
  byId("shortcut-status").textContent = shortcutLabel;
  quickShortcutChip.textContent = shortcutLabel;
  quickShortcutChip.classList.toggle("is-warn", !activeKey);

  showError(byId("settings-error"), settingsError);
  byId("ocr-shortcut-hint").hidden = !ocrShortcutActive;
  showError(byId("ocr-shortcut-error"), ocrShortcutError);
  settingsAlertDot.hidden = !settingsError && !ocrShortcutError && Boolean(activeKey);

  renderOcr(ocr, busy, calculationBlocked);
  renderHistory(history, nextHistoryStatus, nextHistoryError, calcBusy);
}

async function invoke(action, errorElement) {
  try {
    render(await action());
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

for (const button of tabButtons) {
  button.addEventListener("click", () => selectTab(button.dataset.tab));
  button.addEventListener("keydown", (event) => {
    const currentIndex = tabButtons.indexOf(button);
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabButtons.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabButtons.length) % tabButtons.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabButtons.length - 1;
    if (nextIndex >= 0) {
      event.preventDefault();
      selectTab(tabButtons[nextIndex].dataset.tab, { focusTab: true });
    }
  });
}

ocrStart.addEventListener("click", () => void invoke(api.startOcr, ocrError));
question.addEventListener("input", updateQuestionControls);
question.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !solve.disabled) {
    event.preventDefault();
    void invoke(() => api.solve(question.value), byId("error"));
  }
});
clearQuestion.addEventListener("click", () => {
  question.value = "";
  updateQuestionControls();
  question.focus();
});
byId("solve-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void invoke(() => api.solve(question.value), byId("error"));
});
copy.addEventListener("click", () => void invoke(() => api.copy(resultId), byId("error")));
historyClear.addEventListener("click", () => void invoke(api.clearHistory, historyError));
ocrDraft.addEventListener("input", updateOcrDraftButtons);
ocrForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!ocrRecalculate.disabled) void invoke(() => api.recalculateOcr(previewId, ocrDraft.value), ocrError);
});
ocrCopyAnswer.addEventListener("click", () => void invoke(() => api.copyOcrAnswer(previewId), ocrError));
ocrCopy.addEventListener("click", () => void invoke(() => api.copyOcr(previewId, ocrDraft.value), ocrError));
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
