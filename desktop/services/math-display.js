const MAX_DISPLAY_LENGTH = 2_000;
const MAX_TOKENS = 400;
const FUNCTIONS = new Set([
  "sin", "cos", "tan", "arcsin", "arccos", "arctan", "log", "ln", "exp", "abs", "lim",
]);
const SUPERSCRIPT_DIGITS = Object.freeze({
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
  "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
});
const SUBSCRIPT_DIGITS = Object.freeze({
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
});

function row(children) {
  const flat = [];
  for (const child of children) {
    if (!child) continue;
    if (child.type === "row") flat.push(...child.children);
    else flat.push(child);
  }
  return { type: "row", children: flat };
}

function textNode(value) {
  return { type: "text", value };
}

function opNode(value) {
  return { type: "op", value };
}

function stripOuterParen(node) {
  if (node?.type === "paren" && node.open === "(" && node.close === ")") {
    return node.body;
  }
  return node;
}

function tokenizeMath(source) {
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    if (tokens.length > MAX_TOKENS) return null;
    const ch = source[index];
    if (/\s/u.test(ch)) {
      index += 1;
      continue;
    }
    if (/[0-9]/u.test(ch)) {
      let end = index + 1;
      while (end < source.length && /[0-9.]/u.test(source[end])) end += 1;
      tokens.push({ type: "num", value: source.slice(index, end) });
      index = end;
      continue;
    }
    if (ch in SUPERSCRIPT_DIGITS) {
      let digits = "";
      while (index < source.length && source[index] in SUPERSCRIPT_DIGITS) {
        digits += SUPERSCRIPT_DIGITS[source[index]];
        index += 1;
      }
      tokens.push({ type: "op", value: "^" });
      tokens.push({ type: "num", value: digits });
      continue;
    }
    if (ch in SUBSCRIPT_DIGITS) {
      let digits = "";
      while (index < source.length && source[index] in SUBSCRIPT_DIGITS) {
        digits += SUBSCRIPT_DIGITS[source[index]];
        index += 1;
      }
      tokens.push({ type: "op", value: "_" });
      tokens.push({ type: "num", value: digits });
      continue;
    }
    if (/[A-Za-z]/u.test(ch)) {
      let end = index + 1;
      while (end < source.length && /[A-Za-z]/u.test(source[end])) end += 1;
      const word = source.slice(index, end);
      const lower = word.toLowerCase();
      if (lower === "sqrt") {
        tokens.push({ type: "sqrt", value: "√" });
      } else if (lower === "pi") {
        tokens.push({ type: "sym", value: "π" });
      } else if (lower === "infinity") {
        tokens.push({ type: "sym", value: "∞" });
      } else if (FUNCTIONS.has(lower)) {
        tokens.push({ type: "fn", value: lower });
      } else if (word.length > 1) {
        for (const letter of word) tokens.push({ type: "var", value: letter });
      } else {
        tokens.push({ type: "var", value: word });
      }
      index = end;
      continue;
    }
    const two = source.slice(index, index + 2);
    if (two === "<=") { tokens.push({ type: "rel", value: "≤" }); index += 2; continue; }
    if (two === ">=") { tokens.push({ type: "rel", value: "≥" }); index += 2; continue; }
    if (two === "!=") { tokens.push({ type: "rel", value: "≠" }); index += 2; continue; }
    if (two === "->") { tokens.push({ type: "rel", value: "→" }); index += 2; continue; }

    if (ch === "√") { tokens.push({ type: "sqrt", value: "√" }); index += 1; continue; }
    if (ch === "π" || ch === "∞" || ch === "∫") { tokens.push({ type: "sym", value: ch }); index += 1; continue; }
    if (ch === "≤" || ch === "≦") { tokens.push({ type: "rel", value: "≤" }); index += 1; continue; }
    if (ch === "≥" || ch === "≧") { tokens.push({ type: "rel", value: "≥" }); index += 1; continue; }
    if (ch === "≠" || ch === "=" || ch === "<" || ch === ">" || ch === "→") {
      tokens.push({ type: "rel", value: ch });
      index += 1;
      continue;
    }
    if (ch === "+" || ch === "±") { tokens.push({ type: "op", value: ch }); index += 1; continue; }
    if (ch === "-" || ch === "−") { tokens.push({ type: "op", value: "-" }); index += 1; continue; }
    if (ch === "*" || ch === "×" || ch === "·") { tokens.push({ type: "op", value: "*" }); index += 1; continue; }
    if (ch === "/" || ch === "÷") { tokens.push({ type: "op", value: "/" }); index += 1; continue; }
    if (ch === "^" || ch === "_") { tokens.push({ type: "op", value: ch }); index += 1; continue; }
    if (ch === "(" || ch === "[") { tokens.push({ type: "open", value: ch }); index += 1; continue; }
    if (ch === ")" || ch === "]") { tokens.push({ type: "close", value: ch }); index += 1; continue; }
    if (ch === "," || ch === ";") { tokens.push({ type: "sep", value: ch }); index += 1; continue; }

    return null;
  }
  return tokens;
}

function endsWithNumber(node) {
  if (!node) return false;
  if (node.type === "num") return true;
  if (node.type === "row" && node.children.length) return endsWithNumber(node.children[node.children.length - 1]);
  return false;
}

function startsWithNumber(node) {
  if (!node) return false;
  if (node.type === "num") return true;
  if (node.type === "row" && node.children.length) return startsWithNumber(node.children[0]);
  return false;
}

function canImplicitMultiply(token) {
  if (!token) return false;
  return token.type === "var"
    || token.type === "fn"
    || token.type === "sym"
    || token.type === "sqrt"
    || token.type === "open";
}

function parseMathTokens(tokens) {
  let cursor = 0;
  const peek = (offset = 0) => tokens[cursor + offset] ?? null;
  const consume = () => tokens[cursor++] ?? null;

  function parseList() {
    const parts = [parseRelation()];
    while (peek()?.type === "sep") {
      const sep = consume().value;
      parts.push({ type: "sep", value: sep });
      parts.push(parseRelation());
    }
    return parts.length === 1 ? parts[0] : row(parts);
  }

  function parseRelation() {
    let left = parseAdd();
    const parts = [left];
    while (peek()?.type === "rel") {
      const rel = consume().value;
      parts.push(opNode(rel));
      parts.push(parseAdd());
    }
    return parts.length === 1 ? parts[0] : row(parts);
  }

  function parseAdd() {
    const parts = [parseMul()];
    while (peek()?.type === "op" && (peek().value === "+" || peek().value === "-" || peek().value === "±")) {
      const operator = consume().value;
      parts.push(opNode(operator === "-" ? "−" : operator));
      parts.push(parseMul());
    }
    return parts.length === 1 ? parts[0] : row(parts);
  }

  function buildMulParts(factors) {
    if (factors.length === 1) return factors[0].node;
    const children = [factors[0].node];
    for (let index = 1; index < factors.length; index += 1) {
      const prev = factors[index - 1].node;
      const current = factors[index].node;
      const needsDot = (endsWithNumber(prev) && startsWithNumber(current))
        || (prev.type === "frac" && current.type === "frac");
      if (needsDot) children.push(opNode("·"));
      else if (prev.type === "fn" || current.type === "fn") children.push({ type: "space" });
      children.push(current);
    }
    return row(children);
  }

  function parseMul() {
    const factors = [{ node: parseUnary() }];
    while (peek()) {
      const next = peek();
      if (next.type === "op" && next.value === "*") {
        consume();
        factors.push({ node: parseUnary() });
      } else if (next.type === "op" && next.value === "/") {
        consume();
        const denominator = parseUnary();
        const numerator = factors.pop().node;
        const fraction = numerator.type === "unary" && numerator.op === "−"
          ? { type: "unary", op: "−", body: { type: "frac", num: stripOuterParen(numerator.body), den: stripOuterParen(denominator) } }
          : { type: "frac", num: stripOuterParen(numerator), den: stripOuterParen(denominator) };
        factors.push({ node: fraction });
      } else if (canImplicitMultiply(next)) {
        factors.push({ node: parseUnary() });
      } else {
        break;
      }
    }
    return buildMulParts(factors);
  }

  function parseUnary() {
    const next = peek();
    if (next?.type === "op" && (next.value === "+" || next.value === "-" || next.value === "±")) {
      consume();
      const body = parseUnary();
      const symbol = next.value === "-" ? "−" : next.value;
      return { type: "unary", op: symbol, body };
    }
    return parsePower();
  }

  function parsePower() {
    let base = parsePrimary();
    while (peek()?.type === "op" && (peek().value === "^" || peek().value === "_")) {
      const operator = consume().value;
      const script = operator === "^" ? parseUnary() : parsePrimary();
      base = operator === "^"
        ? { type: "sup", base, exp: stripOuterParen(script) }
        : { type: "sub", base, sub: stripOuterParen(script) };
    }
    return base;
  }

  function parsePrimary() {
    const token = peek();
    if (!token) throw new Error("Unexpected end");

    if (token.type === "num") { consume(); return { type: "num", value: token.value }; }
    if (token.type === "var") { consume(); return { type: "var", value: token.value }; }
    if (token.type === "sym") { consume(); return { type: "sym", value: token.value }; }

    if (token.type === "sqrt") {
      consume();
      if (peek()?.type === "open" && peek().value === "(") {
        const grouped = parseGroup();
        return { type: "sqrt", body: stripOuterParen(grouped) };
      }
      const operand = parsePower();
      return { type: "sqrt", body: stripOuterParen(operand) };
    }

    if (token.type === "fn") {
      consume();
      let head = { type: "fn", value: token.value };
      if (peek()?.type === "op" && peek().value === "_") {
        consume();
        head = { type: "sub", base: head, sub: stripOuterParen(parsePrimary()) };
      }
      if (peek()?.type === "op" && peek().value === "^") {
        consume();
        head = { type: "sup", base: head, exp: stripOuterParen(parseUnary()) };
      }
      if (peek()?.type === "open") {
        const arg = parseGroup();
        return row([head, arg]);
      }
      return head;
    }

    if (token.type === "open") {
      return parseGroup();
    }

    throw new Error(`Unexpected token: ${token.type}`);
  }

  function parseGroup() {
    const open = consume().value;
    const body = parseList();
    if (peek()?.type !== "close") throw new Error("Missing closing bracket");
    const close = consume().value;
    return { type: "paren", open, close, body };
  }

  const ast = parseList();
  if (cursor !== tokens.length) throw new Error("Trailing tokens");
  return ast;
}

function parseMathSegment(segment) {
  const trimmed = segment.trim();
  if (!trimmed || trimmed.length > MAX_DISPLAY_LENGTH) return null;
  const tokens = tokenizeMath(trimmed);
  if (!tokens || tokens.length === 0) return null;
  try {
    return parseMathTokens(tokens);
  } catch {
    return null;
  }
}

function splitConditionSuffix(text) {
  const match = /^(.*?)（ただし\s*(.+?)）$/u.exec(text);
  if (!match) return { main: text, condition: "" };
  return { main: match[1].trim(), condition: match[2].trim() };
}

function buildLineDisplay(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const { main, condition } = splitConditionSuffix(trimmed);
  const parsedMain = parseMathSegment(main);
  if (parsedMain && !condition) return parsedMain;
  if (parsedMain && condition) {
    const condParts = condition.split(/[、,]/u).map((part) => part.trim()).filter(Boolean);
    const condChildren = [textNode("（ただし ")];
    condParts.forEach((part, index) => {
      if (index > 0) condChildren.push(textNode("、"));
      condChildren.push(parseMathSegment(part) ?? textNode(part));
    });
    condChildren.push(textNode("）"));
    return row([parsedMain, { type: "cond", children: condChildren }]);
  }
  const labeled = /^([^:：\n]{1,24}[:：]\s*)(.+)$/u.exec(trimmed);
  if (labeled) {
    const rhs = buildLineDisplay(labeled[2]);
    if (rhs && rhs.type !== "text") {
      return row([textNode(labeled[1]), rhs]);
    }
  }
  return textNode(trimmed);
}

/**
 * Converts a verified answer or formula text into a safe, JSON-serializable
 * display tree for rich math rendering without innerHTML or external libraries.
 */
export function buildMathDisplay(value) {
  const text = typeof value === "string" ? value.replace(/\r\n?/gu, "\n").trim() : "";
  if (!text) return null;
  if (text.length > MAX_DISPLAY_LENGTH) {
    return { type: "lines", lines: [textNode(text.slice(0, MAX_DISPLAY_LENGTH))] };
  }
  const rawLines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const lines = rawLines.map((line) => buildLineDisplay(line)).filter(Boolean);
  return lines.length ? { type: "lines", lines } : null;
}
