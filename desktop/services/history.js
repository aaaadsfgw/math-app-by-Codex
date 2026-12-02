import { MAX_INPUT_LENGTH } from "./engine.js";

const DEFAULT_MAX_ENTRIES = 20;
const VALID_SOURCES = new Set(["manual", "shortcut", "ocr"]);

function clampText(value, maxLength = MAX_INPUT_LENGTH) {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/gu, "\n").trim().slice(0, maxLength);
}

function clampSteps(steps) {
  if (!Array.isArray(steps)) return Object.freeze([]);
  const list = [];
  for (const step of steps.slice(0, 30)) {
    if (!step || typeof step !== "object") continue;
    const content = clampText(String(step.content ?? ""), 500);
    const explanation = clampText(String(step.explanation ?? ""), 500);
    if (!content && !explanation) continue;
    list.push(Object.freeze({
      type: clampText(String(step.type ?? "transformation"), 32) || "transformation",
      content,
      explanation,
    }));
  }
  return Object.freeze(list);
}

export function createSessionHistory({
  maxEntries = DEFAULT_MAX_ENTRIES,
  now = () => new Date().toISOString(),
} = {}) {
  let entries = [];
  let nextId = 0;

  return {
    add({
      source = "manual",
      question = "",
      answer = "",
      kind = "exact",
      conditions = [],
      category = "",
      approximateAnswer = "",
      verification = "",
      steps = [],
    } = {}) {
      const cleanAnswer = clampText(answer);
      if (!cleanAnswer) return null;
      const entry = Object.freeze({
        id: ++nextId,
        source: VALID_SOURCES.has(source) ? source : "manual",
        question: clampText(question),
        answer: cleanAnswer,
        kind: typeof kind === "string" && kind ? kind : "exact",
        conditions: Array.isArray(conditions)
          ? Object.freeze(conditions.map((item) => clampText(String(item), 256)).filter(Boolean))
          : Object.freeze([]),
        category: clampText(category, 64),
        approximateAnswer: clampText(approximateAnswer, 256),
        verification: clampText(verification, 500),
        steps: clampSteps(steps),
        createdAt: String(now()),
      });
      entries = [entry, ...entries].slice(0, maxEntries);
      return entry;
    },
    list() {
      return [...entries];
    },
    find(id) {
      if (!Number.isSafeInteger(id)) return null;
      return entries.find((entry) => entry.id === id) ?? null;
    },
    clear() {
      const hadEntries = entries.length > 0;
      entries = [];
      return hadEntries;
    },
  };
}
