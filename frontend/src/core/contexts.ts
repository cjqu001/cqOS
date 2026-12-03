// GTD contexts: where you are or what you need to do a task. Shown as
// suggestions wherever a task is added or edited, so nobody has to remember them.

export const CONTEXTS = ["@computer", "@calls", "@office", "@home", "@errands", "@clinic", "@anywhere"];

const TOKEN = /(^|\s)(@[a-z][\w-]*)(?=\s|$)/i;

/** Pull a typed "@context" out of a task title: "call dean @calls" -> { title: "call dean", context: "@calls" }. */
export function parseContext(text: string): { title: string; context?: string } {
  const m = TOKEN.exec(text);
  if (!m) return { title: text.trim() };
  const raw = m[2].toLowerCase();
  const known = CONTEXTS.find((c) => c === raw);
  const title = (text.slice(0, m.index) + m[1] + text.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim();
  return { title, context: known ?? raw };
}

/** Contexts matching a trailing "@partial" being typed, e.g. "call dean @ca" -> ["@calls"]. */
export function contextSuggestions(text: string): string[] {
  const m = /(^|\s)(@[\w-]*)$/.exec(text);
  if (!m) return [];
  const partial = m[2].toLowerCase();
  return CONTEXTS.filter((c) => c.startsWith(partial) && c !== partial);
}

/** Replace a trailing "@partial" with the chosen context. */
export function completeContext(text: string, context: string): string {
  return text.replace(/(^|\s)@[\w-]*$/, `$1${context} `);
}
