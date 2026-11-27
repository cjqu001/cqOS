// Spoken / typed habit logging: "log pushups 5", "mark multivitamins done",
// "I did twenty glute squeezes yesterday", "mark sprints missed".
// Pure functions so the parser is unit-tested without a tracker.
import { isoDate, parseDate } from "./dates";
import type { HabitEdit } from "./habitFeed";
import type { Habit } from "./types";

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

function wordsToNumber(words: string[]): number | undefined {
  const parts = words.filter((w) => w !== "and");
  if (!parts.length || !parts.every((w) => w in NUMBER_WORDS)) return undefined;
  return parts.reduce((n, w) => (w === "hundred" ? Math.max(1, n) * 100 : n + NUMBER_WORDS[w]), 0);
}

function similarity(a: string, b: string): number {
  const ca = a.replace(/ /g, "");
  const cb = b.replace(/ /g, "");
  if (ca === cb) return 1;
  const m = ca.length;
  const n = cb.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (ca[i - 1] === cb[j - 1] ? 0 : 1));
    }
  }
  return 1 - d[m][n] / Math.max(m, n, 1);
}

const singular = (s: string) => s.replace(/(es|s)$/, "");

/** "sqz" abbreviates "squeeze": same first letter, letters appear in order. */
function abbreviates(short: string, long: string): boolean {
  if (!short || short[0] !== long[0] || short.length >= long.length) return false;
  let i = 0;
  for (const ch of long) if (ch === short[i]) i++;
  return i === short.length;
}

/** Word-by-word match where each habit word equals, or abbreviates, the spoken word ("glute sqz" ← "glute squeeze"). */
function wordMatch(spoken: string, habit: string): number {
  const a = spoken.split(" ");
  const b = habit.split(" ");
  if (a.length !== b.length || a.length < 2) return 0;
  return a.every((w, i) => singular(w) === singular(b[i]) || abbreviates(b[i], w)) ? 0.85 : 0;
}

/** Which habit a spoken name refers to (plurals, abbreviations and small mishearings allowed). */
export function matchHabit(name: string, habits: Habit[]): Habit | undefined {
  const q = name.toLowerCase().trim();
  let best: { h: Habit; s: number } | undefined;
  for (const h of habits) {
    const n = h.name.toLowerCase();
    const s = Math.max(wordMatch(q, n), similarity(q, n), similarity(singular(q), n), similarity(q, singular(n)), similarity(singular(q), singular(n)));
    if (!best || s > best.s) best = { h, s };
  }
  return best && best.s >= 0.72 ? best.h : undefined;
}

export interface ParsedHabitLog { name: string; day: string; edit?: HabitEdit; done?: boolean }

const STATE_WORDS: { re: RegExp; kind: "missed" | "clear" | "done" }[] = [
  { re: / (?:as )?(?:missed|skipped)(?= )/, kind: "missed" },
  { re: / (?:as )?(?:clear|cleared|erase|erased|blank|undone)(?= )/, kind: "clear" },
  { re: / (?:as )?(?:done|complete|completed|finished|taken)(?= )/, kind: "done" },
];

/** Parse the argument of a habit-logging command. Text is already normalized (lower case, no punctuation). */
export function parseHabitLog(arg: string, today: string = isoDate()): ParsedHabitLog | null {
  let s = ` ${arg.trim()} `;
  let day = today;
  if (/ yesterday /.test(s)) {
    const d = parseDate(today);
    d.setDate(d.getDate() - 1);
    day = isoDate(d);
    s = s.replace(/ (?:for )?yesterday /, " ");
  }
  s = s.replace(/ (?:for )?today /, " ");
  let edit: HabitEdit | undefined;
  let done = false;
  for (const w of STATE_WORDS) {
    if (w.re.test(s)) {
      s = s.replace(w.re, " ");
      if (w.kind === "missed") edit = { missed: true };
      else if (w.kind === "clear") edit = { clear: true };
      else done = true;
      break;
    }
  }
  s = s.replace(/ (?:reps|times|count|minutes|mins)(?= )/g, " ").replace(/ (?:of|for|to|as)(?= )/g, " ").replace(/\s+/g, " ").trim();
  if (!edit) {
    const digit = s.match(/(?:^| )(\d+(?:\.\d+)?)(?= |$)/);
    if (digit) {
      edit = { value: Number(digit[1]) };
      s = s.replace(digit[0], " ").trim();
    } else {
      const words = s.split(" ");
      for (let k = Math.min(4, words.length - 1); k >= 1 && !edit; k--) {
        const head = wordsToNumber(words.slice(0, k));
        const tail = wordsToNumber(words.slice(-k));
        if (head !== undefined) { edit = { value: head }; s = words.slice(k).join(" "); }
        else if (tail !== undefined) { edit = { value: tail }; s = words.slice(0, -k).join(" "); }
      }
    }
  }
  const name = s.replace(/\s+/g, " ").trim();
  return name ? { name, day, edit, done } : null;
}

/** Resolve a parsed command against the live habits: the edit to send, or a message to show/speak. */
export function resolveHabitLog(p: ParsedHabitLog, habits: Habit[]): { habit: Habit; edit: HabitEdit } | { error: string } {
  const habit = matchHabit(p.name, habits);
  if (!habit) return { error: `No habit called “${p.name}” in your Habit Tracker` };
  if (p.edit) return { habit, edit: p.edit };
  if (habit.inputType === "check") return { habit, edit: { value: 1 } };
  return { error: `How many ${habit.name}? Say “log ${habit.name} 10”.` };
}

export function describeEdit(habit: Habit, day: string, edit: HabitEdit, today: string = isoDate()): string {
  const when = day === today ? "today" : `on ${parseDate(day).toLocaleDateString(undefined, { weekday: "long" })}`;
  if ("missed" in edit) return `Marked ${habit.name} missed ${when}`;
  if ("clear" in edit) return `Cleared ${habit.name} ${when}`;
  if (habit.inputType === "check") return `Marked ${habit.name} done ${when}`;
  return `Logged ${habit.name}: ${edit.value}${habit.unit && habit.unit !== "count" ? ` ${habit.unit}` : ""} ${when}`;
}
