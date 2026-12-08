import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createCalculator } from "../desktop/services/calculator.js";
import { createEngine } from "../desktop/services/engine.js";
import { buildErrorGuidance } from "../desktop/services/error-guidance.js";
import { createSessionHistory } from "../desktop/services/history.js";
import { buildMathDisplay } from "../desktop/services/math-display.js";
import { createOcrWorkflow } from "../desktop/services/ocr-workflow.js";
import { APP_USER_MODEL_ID, applyTaskbarAppDetails, buildTaskbarAppDetails } from "../desktop/services/taskbar.js";

function collectTypes(node, types = new Set()) {
  if (!node || typeof node !== "object") return types;
  if (node.type) types.add(node.type);
  if (Array.isArray(node.lines)) for (const line of node.lines) collectTypes(line, types);
  if (Array.isArray(node.children)) for (const child of node.children) collectTypes(child, types);
  for (const key of ["body", "num", "den", "base", "exp", "sub"]) {
    if (node[key]) collectTypes(node[key], types);
  }
  return types;
}

test("buildMathDisplay formats fractions, radicals, powers, functions, and conditions cleanly", () => {
  const normalLine = buildMathDisplay("y=-(4/3)x+19/24");
  assert.equal(normalLine.type, "lines");
  assert.equal(normalLine.lines.length, 1);
  assert.ok(collectTypes(normalLine).has("frac"));
  assert.ok(collectTypes(normalLine).has("var"));

  const radicalFraction = buildMathDisplay("(-8+16√2)/3");
  const radicalTypes = collectTypes(radicalFraction);
  assert.ok(radicalTypes.has("frac"));
  assert.ok(radicalTypes.has("sqrt"));

  const derivative = buildMathDisplay("6*x*cos(3*x^2)");
  const derivativeTypes = collectTypes(derivative);
  assert.ok(derivativeTypes.has("fn"));
  assert.ok(derivativeTypes.has("sup"));

  const conditional = buildMathDisplay("x-3（ただし x≠2）");
  const conditionalTypes = collectTypes(conditional);
  assert.ok(conditionalTypes.has("cond"));

  const piFraction = buildMathDisplay("√2/(2*pi)");
  const piTypes = collectTypes(piFraction);
  assert.ok(piTypes.has("frac"));
  assert.ok(piTypes.has("sqrt"));
  assert.ok(piTypes.has("sym"));

  const multiRoots = buildMathDisplay("x=1/2,3");
  assert.ok(collectTypes(multiRoots).has("frac"));
  assert.ok(collectTypes(multiRoots).has("sep"));

  const logSub = buildMathDisplay("log_2(x)");
  assert.ok(collectTypes(logSub).has("sub"));
  assert.ok(collectTypes(logSub).has("fn"));

  const labeledStep = buildMathDisplay("導関数: 6*x*cos(3*x^2)");
  const labeledTypes = collectTypes(labeledStep);
  assert.ok(labeledTypes.has("text"));
  assert.ok(labeledTypes.has("fn"));
  assert.ok(labeledTypes.has("sup"));
});

test("buildMathDisplay safely falls back on prose, empty, and oversized inputs without throwing", () => {
  assert.equal(buildMathDisplay(""), null);
  assert.equal(buildMathDisplay("   "), null);

  const prose = buildMathDisplay("解なし");
  assert.equal(prose.lines[0].type, "text");
  assert.equal(prose.lines[0].value, "解なし");

  const huge = buildMathDisplay("x+".repeat(2_000) + "1");
  assert.equal(huge.type, "lines");
  assert.equal(huge.lines[0].type, "text");
  assert.ok(huge.lines[0].value.length <= 2_000);
});

test("createSessionHistory keeps the latest 20 verified entries in memory and supports safe lookup and clear", () => {
  let tick = 0;
  const history = createSessionHistory({
    maxEntries: 20,
    now: () => `2026-11-24T00:00:${String(tick++).padStart(2, "0")}.000Z`,
  });
  assert.deepEqual(history.list(), []);
  assert.equal(history.add({ source: "manual", question: "1+1", answer: "" }), null);

  for (let index = 1; index <= 25; index += 1) {
    history.add({
      source: index % 3 === 0 ? "ocr" : index % 2 === 0 ? "shortcut" : "manual",
      question: `${index}+1`,
      answer: String(index + 1),
      kind: "exact",
      conditions: [],
    });
  }

  const list = history.list();
  assert.equal(list.length, 20);
  assert.equal(list[0].question, "25+1");
  assert.equal(list[0].answer, "26");
  assert.equal(list[19].question, "6+1");

  const found = history.find(list[0].id);
  assert.equal(found?.answer, "26");
  assert.equal(history.find("not-an-id"), null);
  assert.equal(history.find(99999), null);

  assert.equal(history.clear(), true);
  assert.deepEqual(history.list(), []);
  assert.equal(history.clear(), false);
});

test("buildErrorGuidance returns actionable hints and examples for common desktop failures", () => {
  const ambiguousPower = buildErrorGuidance("構造が失われています。", "x2");
  assert.match(ambiguousPower.title, /指数|乗算/u);
  assert.ok(ambiguousPower.examples.some((item) => item.value.includes("x^2")));

  const ambiguousFraction = buildErrorGuidance("分母の範囲が曖昧です。", "1/2x=3");
  assert.match(ambiguousFraction.title, /分数/u);
  assert.ok(ambiguousFraction.examples.some((item) => item.value.includes("1/(2x)")));

  const timeout = buildErrorGuidance("計算が制限時間内に完了しませんでした。", "x^100");
  assert.match(timeout.title, /タイムアウト/u);

  const unsupported = buildErrorGuidance("対応するソルバーがありません。", "円の面積を求めよ");
  assert.match(unsupported.title, /対応形式/u);
  assert.ok(unsupported.examples.length >= 2);

  const clipboardChanged = buildErrorGuidance("計算中にクリップボードのテキストが変わったため、コピーを中止しました。", "2+3");
  assert.match(clipboardChanged.title, /クリップボード保護/u);

  assert.equal(buildErrorGuidance(""), null);
});

test("calculator and OCR workflow record verified solutions into session history without recording failures", async () => {
  const history = createSessionHistory();
  let clipboardText = "2+3";
  let now = 0;
  const clipboard = {
    async readText() { return clipboardText; },
    async writeText(value) { clipboardText = value; },
    async captureStamp() { return 1; },
    async writeIfUnchanged(_stamp, value) { clipboardText = value; return true; },
  };
  const engine = {
    async run(mode, input) {
      if (mode === "initialize") return { ok: true };
      if (input === "x2") return { ok: false, error: "曖昧なべき乗です。" };
      return { ok: true, answer: "5", kind: "exact", conditions: [] };
    },
    close() {},
  };

  const calculator = createCalculator({
    engine,
    clipboard,
    onChange() {},
    onSolved: (entry) => history.add(entry),
    now: () => now,
  });
  await calculator.initialize();
  await calculator.solveManual("2+3");
  assert.equal(history.list().length, 1);
  assert.equal(history.list()[0].source, "manual");

  await calculator.solveManual("x2");
  assert.equal(history.list().length, 1);
  assert.equal(calculator.getState().lastInput, "x2");

  clipboardText = "2+3";
  now += 1_000;
  await calculator.solveClipboard();
  assert.equal(history.list().length, 2);
  assert.equal(history.list()[0].source, "shortcut");

  const ocr = createOcrWorkflow({
    capture: { async select() { return Uint8Array.of(1); } },
    recognize: async () => ({
      model: "pix2text",
      structuredCandidate: { questionLabel: "", instructionText: "", formulaText: "2+3", rawFormulaText: "2+3" },
      warnings: [],
    }),
    calculator,
    clipboard,
    isCalculationBusy: () => false,
    onChange() {},
    notify() {},
    onSolved: (entry) => history.add(entry),
  });
  await ocr.start();
  assert.equal(history.list().length, 3);
  assert.equal(history.list()[0].source, "ocr");
  assert.equal(history.list()[0].answer, "5");
});

test("desktop renderer HTML keeps unique IDs, valid workspace/dialog landmarks, and matches every script selector", async () => {
  const html = await readFile(new URL("../desktop/renderer/index.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../desktop/renderer/renderer.js", import.meta.url), "utf8");

  const ids = [...html.matchAll(/\bid="([^"]+)"/gu)].map((match) => match[1]);
  const idSet = new Set(ids);
  assert.equal(idSet.size, ids.length, "desktop renderer HTML must not contain duplicate IDs");

  for (const match of script.matchAll(/\bbyId\("([^"]+)"\)/gu)) {
    assert.ok(idSet.has(match[1]), `Missing DOM element referenced by renderer.js: #${match[1]}`);
  }

  for (const requiredId of ["solve-form", "ocr-panel", "history-list", "settings-dialog", "settings-open"]) {
    assert.ok(idSet.has(requiredId), `Missing expected desktop landmark #${requiredId}`);
  }
  assert.match(html, /id="settings-dialog"[^>]*role="dialog"[^>]*aria-modal="true"/u);
  assert.match(html, /aria-controls="settings-dialog"/u);
});

test("desktop worker exposes calculation steps, verification evidence, and approximation into results and history", async (t) => {
  const history = createSessionHistory();
  const engine = createEngine();
  const calculator = createCalculator({
    engine,
    clipboard: { async readText() { return ""; }, async writeText() {} },
    onChange() {},
    onSolved: (entry) => history.add(entry),
  });
  t.after(() => calculator.close());
  await calculator.initialize();

  await calculator.solveManual("3x^2+2x-2=0");
  const quad = calculator.getState().result;
  assert.equal(quad.category, "二次方程式");
  assert.ok(Array.isArray(quad.steps) && quad.steps.length >= 2);
  assert.match(quad.verification, /代入|判別式/u);
  assert.ok(quad.approximateAnswer.length > 0);

  await calculator.solveManual("∫_0^1 x^2 dx");
  const integral = calculator.getState().result;
  assert.equal(integral.answer, "1/3");
  assert.ok(Array.isArray(integral.steps) && integral.steps.length >= 3);
  assert.match(integral.verification, /再計算|原始関数/u);

  const saved = history.list();
  assert.equal(saved.length, 2);
  assert.equal(saved[0].answer, "1/3");
  assert.equal(saved[0].steps.length, integral.steps.length);
  assert.equal(saved[0].verification, integral.verification);
  assert.equal(saved[1].category, "二次方程式");
  assert.equal(saved[1].approximateAnswer, quad.approximateAnswer);
});

test("buildTaskbarAppDetails produces a valid Windows relaunch command for unpackaged and packaged launches", () => {
  const unpackaged = buildTaskbarAppDetails({
    isPackaged: false,
    execPath: "C:\\Users\\test\\app\\node_modules\\electron\\dist\\electron.exe",
    appPath: "C:\\Users\\test\\ドキュメント\\app\\",
    iconPath: "C:\\Users\\test\\ドキュメント\\app\\desktop\\icon.ico",
    displayName: "電卓",
  });
  assert.deepEqual(unpackaged, {
    appId: APP_USER_MODEL_ID,
    relaunchCommand: "\"C:\\Users\\test\\app\\node_modules\\electron\\dist\\electron.exe\" \"C:\\Users\\test\\ドキュメント\\app\"",
    relaunchDisplayName: "電卓",
    appIconPath: "C:\\Users\\test\\ドキュメント\\app\\desktop\\icon.ico",
    appIconIndex: 0,
  });

  const packaged = buildTaskbarAppDetails({
    isPackaged: true,
    execPath: "C:\\Program Files\\Dentaku\\Dentaku.exe",
    appPath: "",
    iconPath: "C:\\Program Files\\Dentaku\\icon.ico",
    displayName: "電卓",
  });
  assert.equal(packaged.relaunchCommand, "\"C:\\Program Files\\Dentaku\\Dentaku.exe\"");
  assert.equal(packaged.relaunchDisplayName, "電卓");

  let received = null;
  const mockWindow = { setAppDetails(details) { received = details; } };
  assert.equal(applyTaskbarAppDetails(mockWindow, {
    isPackaged: false,
    execPath: "C:\\electron.exe",
    appPath: "C:\\app",
    displayName: "電卓",
  }, { platform: "darwin" }), null);
  assert.equal(received, null);

  applyTaskbarAppDetails(mockWindow, {
    isPackaged: false,
    execPath: "C:\\electron.exe",
    appPath: "C:\\app",
    iconPath: "C:\\app\\icon.ico",
    displayName: "電卓",
  }, { platform: "win32" });
  assert.equal(received?.appId, APP_USER_MODEL_ID);
  assert.equal(received?.relaunchCommand, "\"C:\\electron.exe\" \"C:\\app\"");
});
