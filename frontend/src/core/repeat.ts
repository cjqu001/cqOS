// Repeating tasks use iCalendar rules (RFC 5545 RRULE), the format Google, Apple and
// CalDAV calendars all read, so a repeat can move to any calendar without translation.
// Supported here: FREQ, INTERVAL and (weekly) BYDAY.
import { addDays, isoDate, parseDate } from "./dates";

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface Repeat { freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY"; interval: number; days: number[] }

export function parseRepeat(rule?: string): Repeat | null {
  if (!rule) return null;
  const parts = Object.fromEntries(rule.replace(/^RRULE:/, "").split(";").map((p) => p.split("=")));
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(parts.FREQ)) return null;
  const days = String(parts.BYDAY ?? "").split(",").map((d) => DAYS.indexOf(d)).filter((d) => d >= 0);
  return { freq: parts.FREQ, interval: Math.max(1, Number.parseInt(parts.INTERVAL ?? "1", 10) || 1), days };
}

export function repeatRule(freq: Repeat["freq"], interval = 1, days: number[] = []): string {
  return [`FREQ=${freq}`, interval > 1 ? `INTERVAL=${interval}` : "", days.length ? `BYDAY=${days.map((d) => DAYS[d]).join(",")}` : ""].filter(Boolean).join(";");
}

export const WEEKDAYS_RULE = repeatRule("WEEKLY", 1, [1, 2, 3, 4, 5]);

/** "Every weekday", "Every 2 weeks on Monday, Thursday". */
export function repeatLabel(rule?: string): string {
  const r = parseRepeat(rule);
  if (!r) return "";
  if (repeatRule(r.freq, r.interval, r.days) === WEEKDAYS_RULE) return "Every weekday";
  const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[r.freq];
  if (r.freq === "WEEKLY" && r.interval === 1 && r.days.length) return `Every ${r.days.map((d) => NAMES[d]).join(", ")}`;
  const every = r.interval === 1 ? `Every ${unit}` : `Every ${r.interval} ${unit}s`;
  return r.freq === "WEEKLY" && r.days.length ? `${every} on ${r.days.map((d) => NAMES[d]).join(", ")}` : every;
}

const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const daysBetween = (a: Date, b: Date) => Math.round((parseDate(isoDate(b)).getTime() - parseDate(isoDate(a)).getTime()) / 86_400_000);

/** The first date after `after` in the series that starts on `start`. Months without that day are skipped, as calendars do. */
export function nextOccurrence(rule: string, start: string, after: string): string | null {
  const r = parseRepeat(rule);
  if (!r) return null;
  const from = parseDate(start);
  if (r.freq === "DAILY" || r.freq === "WEEKLY") {
    const days = r.days.length ? r.days : [from.getDay()];
    // A weekly rule with days repeats within one cycle of weeks, so the search is bounded.
    const first = after >= start ? addDays(after, 1) : from;
    for (let i = 0; i <= 7 * (r.interval + 1) + r.interval; i++) {
      const d = addDays(first, i);
      if (r.freq === "DAILY" ? daysBetween(from, d) % r.interval === 0
        : days.includes(d.getDay()) && (daysBetween(monday(from), monday(d)) / 7) % r.interval === 0) return isoDate(d);
    }
    return null;
  }
  const step = r.freq === "MONTHLY" ? r.interval : 12 * r.interval;
  for (let i = 0; i < 1200; i++) {
    const d = new Date(from.getFullYear(), from.getMonth() + i * step, from.getDate());
    if (d.getDate() === from.getDate() && isoDate(d) > after) return isoDate(d);
  }
  return null;
}
