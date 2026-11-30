import { MAX_INPUT_LENGTH } from "./engine.js";

const DEFAULT_MAX_ENTRIES = 20;
const VALID_SOURCES = new Set(["manual", "shortcut", "ocr"]);

function clampText(value, maxLength = MAX_INPUT_LENGTH) {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/gu, "\n").trim().slice(0, maxLength);
}

export function createSessionHistory({
  maxEntries = DEFAULT_MAX_ENTRIES,
  now = () => new Date().toISOString(),
} = {}) {
  let entries = [];
  let nextId = 0;

  return {
    add({ source = "manual", question = "", answer = "", kind = "exact", conditions = [] } = {}) {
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
