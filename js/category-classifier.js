import { parseMathExpression } from "./math-core/expression-parser.js";
import { parseEquationInput } from "./solver/equation-input.js";
import { detectSingleVariableForParts, scanExpressionVariables } from "./solver/variable-adapter.js";

const CATEGORIES = Object.freeze([
  "一次方程式",
  "二次方程式",
  "分数方程式",
  "式の計算",
  "連立方程式",
  "不等式",
  "指数・対数",
  "三角関数",
  "微分",
  "積分",
  "極限",
  "数列",
  "確率",
  "図形",
  "ベクトル",
  "基数変換",
  "パーセント",
  "その他",
]);

export { CATEGORIES };
export const CATEGORY_NAMES = CATEGORIES;

function normalizedText(value) {
  return String(value ?? "")
    .replace(/[²²]/g, "^2")
    .normalize("NFKC")
    .replace(/[−‐-―−]/g, "-")
    .replace(/％/g, "%")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function addSignal(scores, reasons, category, weight, reason) {
  scores.set(category, (scores.get(category) ?? 0) + weight);
  if (!reasons.has(category)) reasons.set(category, []);
  if (!reasons.get(category).includes(reason)) reasons.get(category).push(reason);
}

function hasEquationWithSingleVariable(question, text) {
  if (!text.includes("=")) return false;
  if (/(?:^|[^a-z])x(?:[^a-z]|$)/i.test(text)) return true;
  const equation = parseEquationInput(question);
  if (!equation.ok) return false;
  const detected = detectSingleVariableForParts([equation.leftSource, equation.rightSource]);
  return detected.kind === "single" || detected.kind === "ambiguous";
}

function hasSingleVariableQuadratic(question, text) {
  if (/(?:x\s*\^\s*2|x2)(?=[^0-9]|$)/i.test(text)) return true;
  const equation = parseEquationInput(question);
  if (!equation.ok) return false;
  const detected = detectSingleVariableForParts([equation.leftSource, equation.rightSource]);
  if (detected.kind !== "single" && detected.kind !== "ambiguous") return false;
  const v = detected.variable;
  return new RegExp(`(?:${v}\\s*\\^\\s*2|${v}2)(?=[^0-9]|$)`, "iu").test(equation.source);
}

function hasTwoVariableSystemSignal(text) {
  if ((text.match(/=/g)?.length ?? 0) < 2) return false;
  if (/x/iu.test(text) && /y/iu.test(text)) return true;
  const mathParts = text.match(/[0-9abckmntxyz.+\-*/^() \t]+=[0-9abckmntxyz.+\-*/^() \t]+/gu);
  if (!mathParts || mathParts.length < 2) return false;
  const vars = new Set();
  for (const part of mathParts) {
    const scan = scanExpressionVariables(part);
    if (scan.hasUnknownIdentifier) return false;
    for (const v of scan.variables) vars.add(v);
  }
  return vars.size === 2;
}

function containsSymbol(node, symbolName) {
  if (node?.type === "symbol") return node.name === symbolName;
  if (node?.type === "unary") return containsSymbol(node.argument, symbolName);
  if (node?.type === "binary") return containsSymbol(node.left, symbolName) || containsSymbol(node.right, symbolName);
  if (node?.type === "call") return node.args.some((arg) => containsSymbol(arg, symbolName));
  return false;
}

function negativeIntegerLiteral(node) {
  if (node?.type === "number" && /^\d+$/u.test(node.value)) {
    return false;
  }
  return Boolean(
    node?.type === "unary"
    && node.operator === "-"
    && node.argument?.type === "number"
    && /^\d+$/u.test(node.argument.value)
    && node.argument.value !== "0",
  );
}

function containsVariableDenominator(node, symbolName) {
  if (node?.type === "binary") {
    if (node.operator === "/" && containsSymbol(node.right, symbolName)) return true;
    if (node.operator === "^" && containsSymbol(node.left, symbolName) && negativeIntegerLiteral(node.right)) {
      return true;
    }
    return containsVariableDenominator(node.left, symbolName) || containsVariableDenominator(node.right, symbolName);
  }
  if (node?.type === "unary") return containsVariableDenominator(node.argument, symbolName);
  if (node?.type === "call") return node.args.some((arg) => containsVariableDenominator(arg, symbolName));
  return false;
}

function hasParsedVariableDenominator(question) {
  try {
    const equation = parseEquationInput(question);
    if (!equation.ok) return false;
    const detected = detectSingleVariableForParts([equation.leftSource, equation.rightSource]);
    const variable = detected.kind === "single" ? detected.variable : "x";
    if (detected.kind !== "default" && detected.kind !== "single") return false;
    const left = parseMathExpression(equation.leftSource, { symbols: [variable] }).ast;
    const right = parseMathExpression(equation.rightSource, { symbols: [variable] }).ast;
    return containsVariableDenominator(left, variable) || containsVariableDenominator(right, variable);
  } catch {
    return false;
  }
}

export function classifyCategory(question) {
  const text = normalizedText(question);
  const relationText = text.replace(/->|→/gu, "");
  const scores = new Map();
  const reasons = new Map();

  if (!text) {
    return { primary: "その他", candidates: ["その他"], confidence: 0, reason: "問題文が空です" };
  }

  if (/連立方程式|連立して|同時に満たす/u.test(text)) addSignal(scores, reasons, "連立方程式", 8, "連立方程式を示す語を検出");
  if (hasTwoVariableSystemSignal(text)) {
    addSignal(scores, reasons, "連立方程式", 6, "複数の未知数と等式を検出");
  }
  if (/不等式|[<>≤≥≦≧]/u.test(relationText)) {
    addSignal(scores, reasons, "不等式", 8, "不等式を示す語または記号を検出");
  }

  if (/展開|因数分解|式を簡単に|簡約|式を整理/u.test(text)) {
    addSignal(scores, reasons, "式の計算", 10, "式変形を示す語を検出");
  }
  if (!/[=<>≤≥≦≧≠\r\n]/u.test(String(question)) && !/^[+-]?[01]{2,}\s*\(\s*2\s*\)$/u.test(text)) {
    try {
      parseMathExpression(question);
      addSignal(scores, reasons, "式の計算", 12, "等号を含まない単一の数式を検出");
    } catch {
      // Classification never repairs prose, equations, or partial expressions.
    }
  }

  if (/二次方程式/u.test(text)) addSignal(scores, reasons, "二次方程式", 9, "「二次方程式」を検出");
  if (hasSingleVariableQuadratic(question, text)) addSignal(scores, reasons, "二次方程式", 7, "変数の2乗項を検出");

  if (/分数方程式|有理方程式/u.test(text)) {
    addSignal(scores, reasons, "分数方程式", 12, "分数方程式を示す語を検出");
  }
  if (hasParsedVariableDenominator(question)) {
    addSignal(scores, reasons, "分数方程式", 11, "変数を含む分母を検出");
  }

  if (/一次方程式/u.test(text)) addSignal(scores, reasons, "一次方程式", 9, "「一次方程式」を検出");
  if (
    hasEquationWithSingleVariable(question, text) &&
    !/(?:[a-z]\s*\^\s*[2-9]|[a-z]2(?=[^0-9]|$)|[a-z0-9)]\s*\^\s*[+-]?\s*(?:[a-z]|\([^)]*[a-z])|(?:^|[^a-z_])(?:log|ln|sin|cos|tan)(?![a-z])|√)/i.test(text)
  ) {
    addSignal(scores, reasons, "一次方程式", 5, "変数を含む一次形式の等式を検出");
  }

  if (
    /対数|(?:^|[^a-z_])(?:log(?![a-z])\s*[_({]?|ln(?![a-z])\s*[(])/i.test(text)
  ) {
    addSignal(scores, reasons, "指数・対数", 8, "logまたは対数表記を検出");
  }
  if (/指数関数|指数法則|累乗|べき乗|[a-z0-9)]\s*\^\s*[+-]?\s*(?:[a-z]|\()/i.test(text)) {
    addSignal(scores, reasons, "指数・対数", 5, "指数・累乗表記を検出");
  }

  if (/三角関数|正弦|余弦|正接|\b(?:sin|cos|tan)\s*[(a-z0-9]/i.test(text)) {
    addSignal(scores, reasons, "三角関数", 8, "三角関数の語または記号を検出");
  }

  const canonicalNormal = /(?:^|[^a-z])normal_(?:x_\s*\[|point_\s*\(|\s*\[)/iu.test(text);
  const fixedCurveYNormal = (
    /^(?:次の\s*)?曲線\s*y\s*=[\s\S]*法線/u.test(text)
  );
  const explicitFunctionNormal = (
    /^(?:次の\s*)?(?:(?:関数\s*)?(?:y|f\s*\(\s*x\s*\))|曲線\s*f\s*\(\s*x\s*\))\s*=[\s\S]*法線/iu.test(text)
  );
  const explicitPolynomialNormal = fixedCurveYNormal || explicitFunctionNormal;
  const namedGeometryNormal = (
    /法線/u.test(text)
    && (
      /右図|左図|下図|上図|図の|図中|第\s*[0-9A-Za-zα-ωΑ-Ω]+\s*図|図\s*(?:[（(]\s*)?[0-9A-Za-zα-ωΑ-Ω]+(?:\s*[)）])?|(?:figure|fig\.?)\s*[0-9A-Za-z]+|画像|写真|スクリーンショット|グラフ/iu.test(text)
      || /円|楕円|放物線|双曲線|陰関数|媒介変数|媒介曲線|パラメータ|パラメトリック|極座標|極方程式/u.test(text)
      || /\b[a-z]\s*\(\s*x\s*,\s*y\s*\)\s*=/iu.test(text)
      || /\br\s*=/iu.test(text)
    )
  );
  const implicitCurveNormal = (
    /法線/u.test(text)
    && !explicitPolynomialNormal
    && /(?=[^。.!！?？\n]*x)(?=[^。.!！?？\n]*y)[^。.!！?？\n]*=[^。.!！?？\n]*法線/iu.test(text)
  );
  const generalGeometryNormal = namedGeometryNormal || implicitCurveNormal;

  if (/微分|導関数|接線の傾き|d\s*\/\s*dx|[a-z]\s*['′]/i.test(text)) addSignal(scores, reasons, "微分", 10, "微分を示す語または記号を検出");
  if (
    /(?:^|[^a-z])tangent_(?:x_\s*\[|point_\s*\(|\s*\[)/iu.test(text)
    || /(?:曲線|関数)[\s\S]*(?:y\s*=|f\s*\(\s*x\s*\)\s*=)[\s\S]*接線\s*の\s*方程式/u.test(text)
  ) {
    addSignal(scores, reasons, "微分", 20, "式と接点が指定された接線の方程式を検出");
  }
  if (
    canonicalNormal
    || explicitPolynomialNormal
  ) {
    addSignal(scores, reasons, "微分", 20, "式と接点が指定された法線の方程式を検出");
  }
  if (generalGeometryNormal) {
    addSignal(scores, reasons, "図形", 30, "一般曲線または図に依存する法線を検出");
  }
  if (
    /(?:^|[^a-z])(?:monotonicity_extrema|monotonicity|extrema)\s*\(/iu.test(text)
    || /関数\s*(?:y|f\s*\(\s*x\s*\))\s*=[\s\S]*(?:増減|極値)/u.test(text)
  ) {
    addSignal(scores, reasons, "微分", 20, "式が指定された多項式の増減または極値を検出");
  }
  if (
    /(?:^|[^a-z])(?:concavity_inflection|concavity|inflection)\s*\(/iu.test(text)
    || /関数\s*(?:y|f\s*\(\s*x\s*\))\s*=[\s\S]*(?:凹凸|変曲点)/u.test(text)
  ) {
    addSignal(scores, reasons, "微分", 20, "式が指定された多項式の凹凸または変曲点を検出");
  }
  if (/積分|不定積分|定積分|∫/u.test(text)) addSignal(scores, reasons, "積分", 10, "積分を示す語または記号を検出");
  if (/(?:^|[^a-z])area_(?:\s*\[|intersections\s*\()|面積[\s\S]*(?:y\s*=|x\s*軸)|(?:y\s*=|x\s*軸)[\s\S]*面積/u.test(text)) {
    addSignal(scores, reasons, "積分", 20, "式で指定された曲線間の面積を検出");
  }
  if (
    /(?:^|[^a-z])volume_(?:x_axis|xaxis|x)_\s*\[/iu.test(text)
    || /体積[\s\S]*(?:回転|まわり|周り)[\s\S]*x\s*軸|x\s*軸[\s\S]*(?:回転|まわり|周り)[\s\S]*体積/u.test(text)
  ) {
    addSignal(scores, reasons, "積分", 20, "式で指定されたx軸回転体の体積を検出");
  }
  if (/極限|(?:^|[^a-z])lim(?=$|[^a-z])|収束値|近づ(?:ける|けた|く)\s*とき/u.test(text)) {
    addSignal(scores, reasons, "極限", 20, "極限を示す語またはlimを検出");
  }
  if (/数列|等差|等比|漸化式|一般項|初項|公差|公比|a[_ₙn]|Σ/u.test(text)) addSignal(scores, reasons, "数列", 7, "数列を示す語または記号を検出");
  if (/確率|場合の数|順列|組合せ|組み合わせ|サイコロ|硬貨|カードを引/u.test(text)) addSignal(scores, reasons, "確率", 7, "確率・場合の数を示す語を検出");

  if (/ベクトル|内積|外積|成分表示|\bvec\b|→[A-Z]{2}/iu.test(text)) addSignal(scores, reasons, "ベクトル", 9, "ベクトルを示す語または記号を検出");

  if (/進数|基数|進法|(?:変換|10進).*[0-9a-z]+\s*\(\s*\d{1,2}\s*\)/iu.test(text)) {
    addSignal(scores, reasons, "基数変換", 9, "進数・基数変換の表記を検出");
  } else if (/^[+-]?[01]{2,}\s*\(\s*2\s*\)$/u.test(text) || /[01]{2,}[₂]/u.test(String(question))) {
    addSignal(scores, reasons, "基数変換", 7, "基数付き数値表記を検出");
  }

  if (/%|パーセント/u.test(text)) addSignal(scores, reasons, "パーセント", 8, "%またはパーセント表記を検出");

  if (/三角形|四角形|多角形|円(?:周|の|と)|面積|周長|内角|外角|図形|三平方|ヘロン|平行線|接線|法線/u.test(text)) {
    addSignal(scores, reasons, "図形", 6, "図形に関する語を検出");
  }
  if (/[A-Z]\s*\(\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\)/u.test(String(question)) && /距離|中点|座標/u.test(text)) {
    addSignal(scores, reasons, "図形", 7, "座標幾何の点と対象を検出");
  }

  if (!scores.size) {
    return { primary: "その他", candidates: ["その他"], confidence: 0.3, reason: "既知の分類シグナルを検出できません" };
  }

  const ranked = [...scores.entries()].sort((left, right) => {
    const scoreDifference = right[1] - left[1];
    return scoreDifference || CATEGORIES.indexOf(left[0]) - CATEGORIES.indexOf(right[0]);
  });
  const [primary, topScore] = ranked[0];
  const secondScore = ranked[1]?.[1] ?? 0;
  const margin = topScore - secondScore;
  const confidence = Number(Math.min(0.98, Math.max(0.5, 0.62 + margin / Math.max(10, topScore) * 0.3)).toFixed(2));
  const candidates = ranked.map(([category]) => category);
  const reason = reasons.get(primary).join("、");
  return { primary, candidates, confidence, reason };
}

export const classifyQuestion = classifyCategory;
export const classifyProblem = classifyCategory;
export default classifyCategory;
