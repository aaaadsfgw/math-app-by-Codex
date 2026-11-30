const api = window.mathStudyLog;
const byId = (id) => document.getElementById(id);
const question = byId("question");
const solve = byId("solve");
const copy = byId("copy");
const shortcutKey = byId("shortcut-key");
const saveShortcut = byId("save-shortcut");
const keepInTray = byId("keep-in-tray");
const ocrForm = byId("ocr-form");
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
let resultId;
let savedKey;
let saving = false;
let previewId;
let previewText = "";
let previewImage = "";
let canActOnPreview = false;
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

for (const key of "ABCDEFGHIJKLMNOPQRSTUVWYZ") {
  shortcutKey.add(new Option(key, key));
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

function renderHistory(entries, statusText, errorText, actionsDisabled) {
  const items = Array.isArray(entries) ? entries : [];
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
      question.focus();
      question.scrollIntoView({ behavior: "smooth", block: "center" });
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
  const nextText = preview?.text ?? "";
  if (previewId !== preview?.id) {
    ocrDraft.value = nextText;
    ocrOriginal.open = false;
  } else if (nextText !== previewText && ocrDraft.value === previewText) {
    ocrDraft.value = nextText;
  }
  previewId = preview?.id;
  previewText = nextText;

  const imageUrl = preview?.imageUrl?.startsWith("data:image/png;base64,") ? preview.imageUrl : "";
  if (imageUrl !== previewImage) {
    if (imageUrl) ocrImage.src = imageUrl;
    else ocrImage.removeAttribute("src");
    previewImage = imageUrl;
  }
  ocrImage.hidden = !imageUrl;

  const modelName = preview?.model === "pix2text" ? "Pix2Text MFR 1.5" : "IBEM";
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
  byId("ocr-result-kind").textContent = result ? (resultKinds[result.kind] ?? "検証済み") : "";
  renderList(byId("ocr-conditions"), result?.conditions);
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
  const failed = phase === "error" || phase === "calculation-error";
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
      question.focus();
    }
  });
}

function render({ calculation, preferences, activeKey, settingsError,
  ocr, ocrShortcutActive, ocrShortcutError, calculationBlocked, pix2textAvailable,
  history, historyStatus: nextHistoryStatus, historyError: nextHistoryError }) {
  const { phase, message, result, guidance } = calculation;
  const busy = phase === "starting" || phase === "working";
  resultId = result?.id;
  solve.disabled = busy || calculationBlocked;
  copy.disabled = busy || calculationBlocked || !result;
  byId("status").textContent = phase === "error" ? "操作を完了できませんでした。" : message;
  showError(byId("error"), phase === "error" ? message : "");
  renderErrorGuidance(byId("error-guidance"), phase === "error" ? guidance : null, (value) => {
    question.value = value;
    question.focus();
  });
  byId("result").hidden = !result;
  renderMathDisplay(byId("answer"), result?.answerDisplay, result?.answer ?? "", byId("answer-raw"));
  byId("result-kind").textContent = resultKinds[result?.kind] ?? "検証済み";
  renderList(byId("conditions"), result?.conditions);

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
    ? `Ctrl+Shift+${activeKey} · クリップボードの数式を計算`
    : `Ctrl+Shift+${savedKey} · 未登録`;
  showError(byId("settings-error"), settingsError);
  byId("ocr-shortcut-hint").hidden = !ocrShortcutActive;
  showError(byId("ocr-shortcut-error"), ocrShortcutError);
  renderOcr(ocr, busy, calculationBlocked);
  renderHistory(history, nextHistoryStatus, nextHistoryError, busy || calculationBlocked);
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
