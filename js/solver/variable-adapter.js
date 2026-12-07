import { DEFAULT_SYMBOLS } from "../math-core/expression-parser.js";
import { failedResult } from "./utils.js";

export const SUPPORTED_VARIABLES = Object.freeze([...DEFAULT_SYMBOLS]);
const SUPPORTED_VARIABLE_SET = new Set(SUPPORTED_VARIABLES);
const RESERVED_IDENTIFIERS = new Set([
  "abs",
  "arccos",
  "arcsin",
  "arctan",
  "cos",
  "e",
  "exp",
  "i",
  "ln",
  "log",
  "pi",
  "sin",
  "sqrt",
  "tan",
]);

function isAsciiLetter(ch) {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
}

function isDigit(ch) {
  return ch >= "0" && ch <= "9";
}

function hasAmbiguousDigitAfter(source, endIndex) {
  let cursor = endIndex;
  while (cursor < source.length && (source[cursor] === " " || source[cursor] === "\t")) {
    cursor += 1;
  }
  if (cursor >= source.length) return false;
  if (isDigit(source[cursor])) return true;
  if (source[cursor] === "." && cursor + 1 < source.length && isDigit(source[cursor + 1])) {
    return true;
  }
  return false;
}

/**
 * Scans a mathematical expression string for variable tokens without disturbing
 * reserved function names (`sin`, `cos`, `log`, `exp`, etc.) or constants (`pi`, `e`, `i`).
 */
export function scanExpressionVariables(source) {
  const text = String(source ?? "");
  const tokens = [];
  const variables = [];
  const seen = new Set();
  let hasUnknownIdentifier = false;
  let hasAmbiguousDigitSuffix = false;

  let index = 0;
  while (index < text.length) {
    if (!isAsciiLetter(text[index])) {
      index += 1;
      continue;
    }
    let end = index + 1;
    while (end < text.length && isAsciiLetter(text[end])) end += 1;
    const raw = text.slice(index, end);
    const lower = raw.toLowerCase();

    if (RESERVED_IDENTIFIERS.has(lower)) {
      index = end;
      continue;
    }

    const chars = [...lower];
    if (!chars.every((ch) => SUPPORTED_VARIABLE_SET.has(ch))) {
      hasUnknownIdentifier = true;
      index = end;
      continue;
    }

    for (let offset = 0; offset < chars.length; offset += 1) {
      const name = chars[offset];
      tokens.push({ start: index + offset, end: index + offset + 1, name });
      if (!seen.has(name)) {
        seen.add(name);
        variables.push(name);
      }
    }
    if (hasAmbiguousDigitAfter(text, end)) {
      hasAmbiguousDigitSuffix = true;
    }
    index = end;
  }

  return Object.freeze({
    tokens,
    variables,
    hasUnknownIdentifier,
    hasAmbiguousDigitSuffix,
  });
}

export function replaceVariableTokens(source, mapping) {
  const text = String(source ?? "");
  const scan = scanExpressionVariables(text);
  if (!scan.tokens.length) return text;
  let output = "";
  let cursor = 0;
  for (const token of scan.tokens) {
    const replacement = mapping[token.name];
    if (!replacement || replacement === text.slice(token.start, token.end)) continue;
    output += text.slice(cursor, token.start) + replacement;
    cursor = token.end;
  }
  return cursor === 0 ? text : output + text.slice(cursor);
}

export function detectSingleVariableForParts(parts) {
  const variables = [];
  const seen = new Set();
  let hasUnknownIdentifier = false;
  let hasAmbiguousDigitSuffix = false;

  for (const part of parts) {
    const scan = scanExpressionVariables(part);
    if (scan.hasUnknownIdentifier) hasUnknownIdentifier = true;
    if (scan.hasAmbiguousDigitSuffix) hasAmbiguousDigitSuffix = true;
    for (const variable of scan.variables) {
      if (!seen.has(variable)) {
        seen.add(variable);
        variables.push(variable);
      }
    }
  }

  if (hasUnknownIdentifier) return { kind: "none", variables };
  if (variables.length === 0 || (variables.length === 1 && variables[0] === "x")) {
    return { kind: "default", variables };
  }
  if (variables.length > 1) {
    return { kind: "multiple", variables };
  }
  const [variable] = variables;
  if (hasAmbiguousDigitSuffix) {
    return { kind: "ambiguous", variable, variables };
  }
  return { kind: "single", variable, variables };
}

export function restoreVariableInText(text, variable) {
  if (typeof text !== "string" || !text || !variable || variable === "x") return text;
  return text.replace(/(?<![A-Za-z_])x(?![A-Za-z0-9_])/gu, variable);
}

function remapStep(step, variable, originalInput, isFirstInput) {
  if (typeof step === "string") return restoreVariableInText(step, variable);
  if (!step || typeof step !== "object") return step;
  const content = isFirstInput && originalInput
    ? originalInput
    : restoreVariableInText(step.content, variable);
  const explanation = restoreVariableInText(step.explanation, variable);
  return Object.freeze({
    ...step,
    content,
    explanation,
  });
}

export function remapSingleVariableResult(result, variable, originalInput = "") {
  if (!result || typeof result !== "object" || !variable || variable === "x") return result;

  const remapped = { ...result };
  if (typeof result.answer === "string") remapped.answer = restoreVariableInText(result.answer, variable);
  if (typeof result.exactAnswer === "string") remapped.exactAnswer = restoreVariableInText(result.exactAnswer, variable);
  if (typeof result.approximateAnswer === "string") {
    remapped.approximateAnswer = restoreVariableInText(result.approximateAnswer, variable);
  }
  if (typeof result.verification === "string") {
    remapped.verification = restoreVariableInText(result.verification, variable);
  }
  if (typeof result.error === "string") {
    remapped.error = restoreVariableInText(result.error, variable);
  }
  if (Array.isArray(result.conditions)) {
    remapped.conditions = Object.freeze(
      result.conditions.map((condition) => restoreVariableInText(condition, variable)),
    );
  }
  if (Array.isArray(result.steps)) {
    let sawInput = false;
    remapped.steps = Object.freeze(
      result.steps.map((step) => {
        const isFirstInput = !sawInput && typeof step === "object" && step?.type === "input";
        if (isFirstInput) sawInput = true;
        return remapStep(step, variable, originalInput, isFirstInput);
      }),
    );
  }
  if (Array.isArray(result.solutionTrace)) {
    let sawInput = false;
    remapped.solutionTrace = Object.freeze(
      result.solutionTrace.map((step) => {
        const isFirstInput = !sawInput && typeof step === "object" && step?.type === "input";
        if (isFirstInput) sawInput = true;
        return remapStep(step, variable, originalInput, isFirstInput);
      }),
    );
  }
  return Object.freeze(remapped);
}

/**
 * Wraps a single-variable (`x`) solver so any single supported variable
 * (`a, b, c, k, m, n, t, y, z`) is solved through the exact same verified solver
 * and mapped back to the user's original variable name.
 */
export function runSingleVariableSolver(
  question,
  { parseInput, buildMappedQuestion, solve, solverId },
) {
  const parsed = parseInput(question);
  if (!parsed?.ok) return solve(question);
  const detected = detectSingleVariableForParts([parsed.leftSource, parsed.rightSource]);
  if (detected.kind === "default" || detected.kind === "none" || detected.kind === "multiple") {
    return solve(question);
  }
  if (detected.kind === "ambiguous") {
    const v = detected.variable;
    return failedResult(
      solverId,
      `${v}の直後の数字は曖昧です。係数なら2${v}、累乗なら${v}^2と入力してください。`,
    );
  }
  const { variable } = detected;
  const mapping = { [variable]: "x" };
  const mappedLeft = replaceVariableTokens(parsed.leftSource, mapping);
  const mappedRight = replaceVariableTokens(parsed.rightSource, mapping);
  const mappedQuestion = buildMappedQuestion(parsed, mappedLeft, mappedRight);
  const result = solve(mappedQuestion);
  return remapSingleVariableResult(result, variable, parsed.source);
}
