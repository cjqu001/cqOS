// Turns one typed (or spoken) line into a task: "call the lab tomorrow 3pm for 30m @calls #QI !".
// Deterministic rules, no AI. Whatever it recognises is listed in `found`, so the add box can
// show it and let you take any of it back (`ignore`); everything else stays in the title.
import { CONTEXTS } from "./contexts";
import { addDays, isoDate, parseDate, uid } from "./dates";
import { WEEKDAYS_RULE, nextOccurrence, repeatLabel, repeatRule } from "./repeat";
import type { Project, Task } from "./types";

export interface Found { kind: "date" | "time" | "length" | "repeat" | "deadline" | "context" | "project" | "star"; text: string; label: string }

export interface QuickAdd {
  title: string;
  fields: Partial<Task>;
  found: Found[];
}

const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_ANY = "sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?";
const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const END = "(?=$|[\\s,.;!?)])";

/** "Today", "Tomorrow", "Friday" (this week) or "Mon, Dec 28". */
export function dayLabel(date: string, now = new Date()): string {
  const n = Math.round((parseDate(date).getTime() - parseDate(isoDate(now)).getTime()) / 86_400_000);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  const d = parseDate(date);
  if (n > 1 && n < 7) return d.toLocaleDateString("en-US", { weekday: "long" });
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

/** "15:30" -> "3:30 PM". */
export function clockLabel(hm: string): string {
  const [h, m] = hm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function lengthLabel(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
}

const dayIndex = (s: string) => DAY_NAMES.findIndex((d) => d.startsWith(s.slice(0, 3).toLowerCase()));

/** A phrase that names a day, or null. `prep`: it followed on/by/until, which allows the loose forms (12/20, "fri"). */
function readDay(raw: string, now: Date, prep: boolean): string | null {
  const s = raw.toLowerCase().trim();
  const today = isoDate(now);
  if (s === "today" || s === "tonight") return today;
  if (/^(tomorrow|tmrw|tmr)$/.test(s)) return isoDate(addDays(now, 1));
  if (s === "this weekend") return now.getDay() === 6 || now.getDay() === 0 ? today : isoDate(addDays(now, 6 - now.getDay()));
  if (s === "next week") return isoDate(addDays(now, 7 - ((now.getDay() + 6) % 7)));
  let m = /^in (\d{1,3}|an?|one|two|three) (day|week|month)s?$/.exec(s);
  if (m) {
    const n = { a: 1, an: 1, one: 1, two: 2, three: 3 }[m[1]] ?? Number(m[1]);
    if (m[2] === "month") { const d = new Date(now.getFullYear(), now.getMonth() + n, now.getDate()); return isoDate(d); }
    return isoDate(addDays(now, m[2] === "week" ? n * 7 : n));
  }
  m = new RegExp(`^(next |this )?(${DAY_ANY})$`).exec(s);
  if (m && (m[1] || prep || DAY_NAMES.includes(m[2]))) {
    const want = dayIndex(m[2]);
    // "next friday" is the Friday of next week; "friday" is the next one to come.
    if (m[1] === "next ") return isoDate(addDays(now, 7 - ((now.getDay() + 6) % 7) + ((want + 6) % 7)));
    return isoDate(addDays(now, ((want - now.getDay() + 7) % 7) || 7));
  }
  const on = (month: number, day: number, year?: number) => {
    const y = year === undefined ? now.getFullYear() : year < 100 ? 2000 + year : year;
    const d = new Date(y, month, day);
    if (d.getMonth() !== month || d.getDate() !== day) return null;
    if (year !== undefined || isoDate(d) >= today) return isoDate(d);
    // "jan 5" in December is next year; "12/14" the day after is something that happened, not a plan.
    return isoDate(d) > isoDate(addDays(now, -90)) ? null : isoDate(new Date(y + 1, month, day));
  };
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return on(Number(m[2]) - 1, Number(m[3]), Number(m[1]));
  m = new RegExp(`^(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?$`).exec(s);
  if (m) return on(MONTHS.indexOf(m[1].slice(0, 3)), Number(m[2]), m[3] ? Number(m[3]) : undefined);
  m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/.exec(s);
  // A bare "1/2" or "5/5" is more often a dose or a score than a date.
  if (m && (prep || m[3])) return on(Number(m[1]) - 1, Number(m[2]), m[3] ? Number(m[3]) : undefined);
  return null;
}

const DAY_PHRASE = `today|tonight|tomorrow|tmrw|tmr|this weekend|next week|in (?:\\d{1,3}|an?|one|two|three) (?:day|week|month)s?|(?:next |this )?(?:${DAY_ANY})|(?:${MONTH}) \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}(?:/(?:\\d{4}|\\d{2}))?`;

/** Clock time as "HH:MM". With no am/pm, 1–7 means the afternoon. */
function readTime(h: number, min: number, half?: string): string | null {
  if (min > 59 || h > 23 || (half && (h < 1 || h > 12))) return null;
  let hour = h;
  if (half) hour = (h % 12) + (half.toLowerCase().startsWith("p") ? 12 : 0);
  else if (h >= 1 && h <= 7) hour = h + 12;
  return `${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function parseQuickAdd(text: string, opts: { now?: Date; projects?: Pick<Project, "id" | "name" | "status">[]; ignore?: string[] } = {}): QuickAdd {
  const now = opts.now ?? new Date();
  const found: Found[] = [];
  const fields: Partial<Task> = {};
  // Phrases the person took back are swapped for markers so no rule sees them, then restored.
  const held: string[] = [];
  let s = ` ${text.replace(/\s+/g, " ").trim()} `;
  (opts.ignore ?? []).forEach((x) => {
    const i = s.toLowerCase().indexOf(x.toLowerCase());
    if (x && i >= 0) { s = `${s.slice(0, i)}\uE000${held.length}\uE001${s.slice(i + x.length)}`; held.push(text.replace(/\s+/g, " ").trim().substring(i - 1, i - 1 + x.length) || x); }
  });

  const take = (pattern: string, read: (m: RegExpExecArray) => Omit<Found, "text"> | null) => {
    const re = new RegExp(`(?<=\\s|\\()(?:${pattern})${END}`, "gi");
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const hit = read(m);
      if (!hit) continue;
      found.push({ ...hit, text: m[0].trim() });
      s = `${s.slice(0, m.index)}${s.slice(m.index + m[0].length)}`;
      return;
    }
  };

  // Repeats first: "every monday" must not be read as "monday".
  take(`every (other |\\d{1,2} )?(day|week|month|year|weekday|(?:${DAY_ANY})(?:(?:, | and |, and )(?:${DAY_ANY}))*)s?`, (m) => {
    const n = m[1] ? (m[1].trim().toLowerCase() === "other" ? 2 : Number(m[1])) : 1;
    const unit = m[2].toLowerCase();
    if (!n) return null;
    const freq = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" }[unit] as "DAILY" | undefined;
    fields.repeat = unit === "weekday" ? WEEKDAYS_RULE : freq ? repeatRule(freq, n)
      : repeatRule("WEEKLY", n, unit.split(/, and |, | and /).map(dayIndex).filter((d, i, a) => a.indexOf(d) === i).sort((a, b) => a - b));
    return { kind: "repeat", label: repeatLabel(fields.repeat) };
  });
  take(`(?:due|by|before|deadline|due by|due on) (${DAY_PHRASE})`, (m) => {
    const d = readDay(m[1], now, true);
    if (!d) return null;
    fields.due = d;
    return { kind: "deadline", label: `Due ${dayLabel(d, now)}` };
  });
  let tonight = false;
  take(`(on |for |until )?(${DAY_PHRASE})`, (m) => {
    const d = readDay(m[2], now, !!m[1]);
    if (!d) return null;
    fields.doOn = d;
    tonight = m[2].toLowerCase() === "tonight";
    return { kind: "date", label: dayLabel(d, now) };
  });
  take(`(?:for )(\\d{1,3}(?:\\.5)?) ?(m|mins?|minutes?|h|hrs?|hours?)|(\\d{1,3}(?:\\.5)?)(m|min|mins|h|hr|hrs)`, (m) => {
    const n = Number(m[1] ?? m[3]) * ((m[2] ?? m[4]).toLowerCase().startsWith("h") ? 60 : 1);
    if (n < 1 || n > 24 * 60) return null;
    fields.minutes = Math.round(n);
    return { kind: "length", label: lengthLabel(fields.minutes) };
  });
  const setTime = (t: string | null): Omit<Found, "text"> | null => {
    if (!t) return null;
    fields.doAt = t;
    return { kind: "time", label: clockLabel(t) };
  };
  take(`(?:at |from )?(\\d{1,2})(?:[: ](\\d{2}))? ?(a\\.?m\\.?|p\\.?m\\.?)`, (m) => setTime(readTime(Number(m[1]), Number(m[2] ?? 0), m[3])));
  if (!fields.doAt) take(`at (\\d{1,2})(?::(\\d{2}))?|(\\d{1,2}):(\\d{2})`, (m) => setTime(readTime(Number(m[1] ?? m[3]), Number(m[2] ?? m[4] ?? 0))));
  if (!fields.doAt) take(`(?:at )?noon`, () => setTime("12:00"));
  if (tonight && !fields.doAt) fields.doAt = "20:00";

  take(`!+`, () => { fields.important = true; return { kind: "star", label: "Starred" }; });
  take(`@[a-z][\\w-]*`, (m) => {
    const c = m[0].toLowerCase();
    fields.context = CONTEXTS.find((x) => x === c) ?? c;
    return { kind: "context", label: fields.context };
  });
  const squash = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  take(`#([\\w-]{2,})`, (m) => {
    const open = (opts.projects ?? []).filter((p) => p.status !== "archived" && p.status !== "completed");
    const p = open.find((x) => squash(x.name).startsWith(squash(m[1]))) ?? open.find((x) => squash(x.name).includes(squash(m[1])));
    if (!p) return null;
    fields.projectId = p.id;
    return { kind: "project", label: p.name };
  });

  // Fill in the day that a time or a repeat implies.
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  if (fields.repeat && !fields.doOn) {
    const passed = !!fields.doAt && fields.doAt <= hm;
    fields.doOn = nextOccurrence(fields.repeat, isoDate(now), isoDate(addDays(now, passed ? 0 : -1))) ?? isoDate(now);
  } else if (fields.doAt && !fields.doOn) {
    fields.doOn = isoDate(addDays(now, fields.doAt <= hm ? 1 : 0));
    found.push({ kind: "date", text: "", label: dayLabel(fields.doOn, now) });
  }
  if (fields.doAt) fields.zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const title = s.replace(/\uE000(\d+)\uE001/g, (_, i) => held[Number(i)])
    .replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").trim();
  return { title, fields, found };
}

/** One line (or several: the first is the title, the rest its notes) as a new task; null when there is no text. */
export function taskFromText(text: string, opts: { now?: Date; projects?: Pick<Project, "id" | "name" | "status">[]; ignore?: string[]; extra?: Partial<Task> } = {}): Task | null {
  const [first, ...rest] = text.trim().split(/\r?\n/);
  const q = parseQuickAdd(first ?? "", opts);
  // "tomorrow 3pm" on its own is still something you typed: keep it as the title.
  const title = q.title || (first ?? "").trim();
  if (!title) return null;
  const notes = rest.join("\n").trim();
  return {
    id: uid("t"), title, status: "next", createdAt: (opts.now ?? new Date()).toISOString(), source: "user",
    ...(/^https?:\/\/\S+$/.test(title) ? { kind: "link" as const } : {}),
    ...q.fields, ...(notes ? { notes } : {}), ...opts.extra,
  };
}

/** "Today 3:00 PM · 30m", for a task's row. */
export function planLabel(t: Pick<Task, "doOn" | "doAt" | "minutes">, now = new Date()): string {
  if (!t.doOn) return "";
  return [`${dayLabel(t.doOn, now)}${t.doAt ? ` ${clockLabel(t.doAt)}` : ""}`, t.doAt && t.minutes ? lengthLabel(t.minutes) : ""].filter(Boolean).join(" · ");
}
