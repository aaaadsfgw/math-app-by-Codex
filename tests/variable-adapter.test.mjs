import assert from "node:assert/strict";
import test from "node:test";
import { createCalculator } from "../desktop/services/calculator.js";
import { createEngine } from "../desktop/services/engine.js";
import { classifyCategory } from "../js/category-classifier.js";
import { solveWorkflow } from "../js/solve-workflow.js";
import { solveQuestion, solveQuestionAsync } from "../js/solver/index.js";

test("1文字の一次・二次・分数・指数・対数方程式を x 以外の変数で厳密に解く", async () => {
  const cases = [
    ["2a+3=11", "a=4", "linear-equation", "一次方程式"],
    ["3(t+2)=15", "t=3", "linear-equation", "一次方程式"],
    ["2y+3=11", "y=4", "linear-equation", "一次方程式"],
    ["2A+3=11", "a=4", "linear-equation", "一次方程式"],
    ["t^2-5t+6=0", "t=2,3", "quadratic-equation", "二次方程式"],
    ["次の方程式を解け: 3a^2+2a-2=0", "a=(-1-√7)/3,(-1+√7)/3", "quadratic-equation", "二次方程式"],
    ["1/(t-1)=2", "t=3/2（ただし t≠1）", "rational-equation", "分数方程式"],
    ["(a^2-1)/(a-1)=0", "a=-1（ただし a≠1）", "rational-equation", "分数方程式"],
    ["2^n=8", "n=3", "exponential-equation", "指数・対数"],
    ["4^t=8", "t=3/2", "exponential-equation", "指数・対数"],
    ["log_2(a)=3", "a=8（ただし a>0）", "logarithmic-equation", "指数・対数"],
    ["log₂(t-1)+log₂(t+1)=3", "t=3（ただし t-1>0、t+1>0）", "logarithmic-equation", "指数・対数"],
    ["ln(k)=0", "k=1（ただし k>0）", "logarithmic-equation", "指数・対数"],
  ];

  for (const [question, expectedAnswer, expectedSolver, expectedCategory] of cases) {
    assert.equal(classifyCategory(question).primary, expectedCategory, `category: ${question}`);
    const sync = solveQuestion(question);
    assert.equal(sync.solved, true, `sync solved: ${question}`);
    assert.equal(sync.verified, true, `sync verified: ${question}`);
    assert.equal(sync.solverId, expectedSolver, `solver: ${question}`);
    assert.equal(sync.answer, expectedAnswer, `answer: ${question}`);

    const workflow = await solveWorkflow(question);
    assert.equal(workflow.presentable, true, `workflow: ${question}`);
    assert.equal(workflow.solverResult.answer, expectedAnswer, `workflow answer: ${question}`);
  }

  const radical = solveQuestion("3a^2+2a-2=0");
  assert.match(radical.approximateAnswer, /^a≈/u);
  assert.doesNotMatch(radical.answer, /\bx\b/u);
});

test("1文字の一次・二次・有理不等式を x 以外の変数で厳密に解く", async () => {
  const cases = [
    ["-3a+6>=0", "a<=2", "linear-inequality"],
    ["t^2-5t+6<=0", "2≤t≤3", "quadratic-inequality"],
    ["1/(a-1)>0", "1<a（ただし a≠1）", "rational-inequality"],
    ["(z^2-1)/(z-1)>=0", "-1≤z<1 または 1<z（ただし z≠1）", "rational-inequality"],
  ];

  for (const [question, expectedAnswer, expectedSolver] of cases) {
    assert.equal(classifyCategory(question).primary, "不等式", `category: ${question}`);
    const result = await solveQuestionAsync(question);
    assert.equal(result.solved, true, question);
    assert.equal(result.verified, true, question);
    assert.equal(result.solverId, expectedSolver, question);
    assert.equal(result.answer, expectedAnswer, question);
  }
});

test("2文字の連立一次方程式を x, y 以外の変数ペアで厳密に解く", async () => {
  const cases = [
    ["a+b=3, a-b=1", "a=2, b=1"],
    ["2m+n=7; m-n=2", "m=3, n=1"],
    ["連立方程式 3t+2z=12, t-z=-1 を解け", "t=2, z=3"],
    ["{ 2(a+b)=10, a-b=1 }", "a=3, b=2"],
    ["a+b=a+b, 2a=2a", "すべての実数の組 (a,b)"],
  ];

  for (const [question, expectedAnswer] of cases) {
    assert.equal(classifyCategory(question).primary, "連立方程式", `category: ${question}`);
    const workflow = await solveWorkflow(question);
    assert.equal(workflow.presentable, true, question);
    assert.equal(workflow.solverResult.solverId, "linear-system", question);
    assert.equal(workflow.solverResult.answer, expectedAnswer, question);
  }
});

test("多変数混在・曖昧連結・3変数連立・ゴミ入力は x 以外の文字でも安全に拒否する", async () => {
  for (const unsafe of [
    "a2-4=0",
    "t2-5t+6=0",
    "a2<4",
    "a2+b=3, a-b=1",
    "a+b=3",
    "x^2-ax=0",
    "y+t^2=4",
    "log_a(t)=3",
    "a+b+c=6, a-b=1",
    "連立方程式 a+b=3 を解け",
    "2a+3=11 garbage",
    "a=1;alert(1)",
    "1/2a=1",
  ]) {
    const workflow = await solveWorkflow(unsafe);
    assert.equal(workflow.presentable, false, `must reject: ${unsafe}`);
    assert.equal(workflow.solverResult.verified, false, `must not verify: ${unsafe}`);
  }
});

test("Windows デスクトップ計算ワーカー経由でも x, y 以外の変数の方程式・連立・不等式を解ける", async (t) => {
  const engine = createEngine();
  const calculator = createCalculator({
    engine,
    clipboard: { async readText() { return ""; }, async writeText() {} },
    onChange() {},
  });
  t.after(() => calculator.close());
  await calculator.initialize();

  for (const [question, expectedAnswer] of [
    ["2a+3=11", "a=4"],
    ["3a^2+2a-2=0", "a=(-1-√7)/3,(-1+√7)/3"],
    ["a+b=3, a-b=1", "a=2, b=1"],
    ["連立方程式 3t+2z=12, t-z=-1 を解け", "t=2, z=3"],
    ["log_2(a)=3", "a=8（ただし a>0）"],
    ["t^2-5t+6<=0", "2≤t≤3"],
  ]) {
    await calculator.solveManual(question);
    const result = calculator.getState().result;
    assert.equal(result?.answer, expectedAnswer, `desktop worker: ${question}`);
    assert.ok(Array.isArray(result?.steps) && result.steps.length >= 2, `steps: ${question}`);
    assert.ok(result?.verification?.length > 0, `verification: ${question}`);
    assert.doesNotMatch(result.answer, /(?<![A-Za-z_])x(?![A-Za-z0-9_])/u, `no stray x in answer: ${question}`);
    assert.doesNotMatch(result.verification, /(?<![A-Za-z_])x(?![A-Za-z0-9_])/u, `no stray x in verification: ${question}`);
  }
});
