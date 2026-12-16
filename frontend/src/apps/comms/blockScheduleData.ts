// Pure helpers for the Block Schedule page: turn the residency feed (New
// Innovations) into rotation blocks, per-day rotations, time off and shifts,
// laid out like a printed intern-year block schedule. Nothing here invents
// data: days without a rotation stay blank.
import { addDays, isoDate, parseDate } from "../../core/dates";
import type { CalendarEvent } from "../../core/types";
import { dayOf, isBlock, lastDay, type ResidencyEvent } from "./Residency";

export type Cat = "inpt" | "peds" | "ob" | "fm" | "elective" | "nights" | "off" | "other";

export const CAT_LABEL: Record<Cat, string> = {
  inpt: "Inpatient",
  peds: "Pediatrics",
  ob: "Obstetrics",
  fm: "Family medicine",
  elective: "Elective",
  nights: "Nights",
  off: "Time off",
  other: "Other",
};

/** Legend order. */
export const CATS: Cat[] = ["inpt", "fm", "peds", "ob", "elective", "nights"];

/** Colour family of a rotation or shift title. */
export function categoryOf(title: string): Cat {
  const t = title.toLowerCase();
  if (/\b(paid time off|pto|vacation|holiday|leave)\b|^off\b/.test(t)) return "off";
  if (/night/.test(t)) return "nights";
  if (/pediatric|\bpeds?\b|newborn|nicu/.test(t)) return "peds";
  if (/obstetric|\bob\b|l&d|labor|gyn/.test(t)) return "ob";
  if (/family medicine|community|clinic|\bfmc\b|rural|outpatient/.test(t)) return "fm";
  if (/inpatient|\bicu\b|ward|admitter|internal medicine|hospital/.test(t)) return "inpt";
  if (/elective|radiology|orthop|emergency|\ber\b|health systems|cardio|derm|surgery|sports/.test(t)) return "elective";
  return "other";
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86_400_000);
}

function eachDay(from: string, to: string, fn: (d: string) => void) {
  for (let d = from; d <= to; d = isoDate(addDays(d, 1))) fn(d);
}

/** Rotation title per day. Where blocks overlap (e.g. a Night Float week inside a month), the shorter one wins. */
export function rotationDays(events: ResidencyEvent[]): Map<string, string> {
  const best = new Map<string, { title: string; len: number }>();
  events.filter((e) => isBlock(e) && categoryOf(e.title) !== "off").forEach((e) => {
    const from = e.start.slice(0, 10), to = lastDay(e), len = daysBetween(from, to);
    eachDay(from, to, (d) => {
      const cur = best.get(d);
      if (!cur || len < cur.len) best.set(d, { title: e.title, len });
    });
  });
  return new Map([...best.entries()].map(([d, v]) => [d, v.title]));
}

export interface Block { n: number; title: string; cat: Cat; start: string; end: string; days: number }

/** Runs of consecutive days on the same rotation, numbered in order. */
export function blockRuns(rot: Map<string, string>): Block[] {
  const days = [...rot.keys()].sort();
  const out: Block[] = [];
  for (const d of days) {
    const title = rot.get(d)!;
    const last = out.at(-1);
    if (last && last.title === title && daysBetween(last.end, d) === 1) { last.end = d; last.days++; continue; }
    out.push({ n: out.length + 1, title, cat: categoryOf(title), start: d, end: d, days: 1 });
  }
  return out;
}

/** Time off: an all-day PTO/Off/Holiday event, or a timed one covering most of a day (New Innovations sends PTO as 12a–12a). */
export function isOffDay(e: ResidencyEvent): boolean {
  if (categoryOf(e.title) !== "off") return false;
  return !!e.allDay || /^(off|paid time off|pto|vacation)\b/i.test(e.title) || new Date(e.end).getTime() - new Date(e.start).getTime() >= 12 * 3_600_000;
}

/** Days marked as time off (PTO, Off, Holiday), with the label to show. */
export function offDays(events: ResidencyEvent[]): Map<string, string> {
  const out = new Map<string, string>();
  events.filter(isOffDay).forEach((e) => {
    if (!e.allDay) { const d = dayOf(e); if (!out.has(d)) out.set(d, e.title); return; }
    eachDay(e.start.slice(0, 10), lastDay(e), (d) => { if (!out.has(d)) out.set(d, e.title); });
  });
  return out;
}

/** Consecutive runs of days in a set (for "Time off: Sep 8–11" and the hatched overlay). */
export function dayRanges(days: Iterable<string>): { start: string; end: string }[] {
  const out: { start: string; end: string }[] = [];
  [...days].sort().forEach((d) => {
    const last = out.at(-1);
    if (last && daysBetween(last.end, d) === 1) last.end = d;
    else out.push({ start: d, end: d });
  });
  return out;
}

export interface DayItem {
  key: string;
  title: string;
  time?: string;
  location?: string;
  hours?: number;
  /** Where it came from: "New Innovations", an hours log, or "CQ OS". */
  source: string;
  mock?: boolean;
  ref?: string;
}

/** Compact clock time like the printed schedule: 7a, 1:30p. */
export function compactTime(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours(), m = d.getMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
}

/** Shifts and appointments per day: residency events that aren't rotation blocks or time off, plus CQ OS calendar events. */
export function dayItems(events: ResidencyEvent[], cq: CalendarEvent[] = []): Map<string, DayItem[]> {
  const out = new Map<string, (DayItem & { sort: string })[]>();
  const add = (day: string, it: DayItem & { sort: string }) => out.set(day, [...(out.get(day) ?? []), it]);
  events.filter((e) => !isBlock(e) && !isOffDay(e)).forEach((e) => {
    add(dayOf(e), {
      key: e.uid, title: e.title, location: e.location, hours: e.hours, source: e.source, ref: e.ref,
      time: e.allDay ? undefined : `${compactTime(e.start)}–${compactTime(e.end)}`, sort: e.allDay ? "" : new Date(e.start).toISOString(),
    });
  });
  cq.forEach((e) => {
    add(isoDate(new Date(e.start)), {
      key: `cq:${e.id}`, title: e.title, location: e.location, source: "CQ OS", mock: e.source === "mock",
      time: `${compactTime(e.start)}–${compactTime(e.end)}`, sort: new Date(e.start).toISOString(),
    });
  });
  return new Map([...out.entries()].map(([d, xs]) => [d, xs.sort((a, b) => a.sort.localeCompare(b.sort)).map((it) => { const { sort, ...rest } = it; void sort; return rest; })]));
}

export interface NowNext {
  now?: { block: Block; dayN: number; total: number };
  next?: { block: Block; inDays: number };
}

/** The block today falls in and the one after it (or the next one ahead, between blocks). */
export function nowAndNext(blocks: Block[], today = isoDate()): NowNext {
  const i = blocks.findIndex((b) => b.start <= today && today <= b.end);
  const res: NowNext = {};
  if (i >= 0) res.now = { block: blocks[i], dayN: daysBetween(blocks[i].start, today) + 1, total: blocks[i].days };
  const nb = blocks.find((b) => b.start > today);
  if (nb) res.next = { block: nb, inDays: daysBetween(today, nb.start) };
  return res;
}

/** Split the year into two strips at the block nearest the midpoint, like the printed timeline. */
export function splitYear(blocks: Block[]): Block[][] {
  if (blocks.length < 6) return blocks.length ? [blocks] : [];
  const mid = parseDate(blocks[0].start).getTime() + (parseDate(blocks.at(-1)!.end).getTime() - parseDate(blocks[0].start).getTime()) / 2;
  const k = blocks.findIndex((b) => parseDate(b.start).getTime() >= mid);
  return k <= 0 ? [blocks] : [blocks.slice(0, k), blocks.slice(k)];
}

/** Sunday-start weeks covering from..to. */
export function weeks(from: string, to: string): string[][] {
  const start = addDays(from, -parseDate(from).getDay());
  const out: string[][] = [];
  for (let d = isoDate(start); d <= to; d = isoDate(addDays(d, 7))) out.push(Array.from({ length: 7 }, (_, i) => isoDate(addDays(d, i))));
  return out;
}

/** Rotation bars within one week row: column runs [s, e) of the same rotation. */
export function weekBars(week: string[], rot: Map<string, string>): { title: string; cat: Cat; s: number; e: number }[] {
  const out: { title: string; cat: Cat; s: number; e: number }[] = [];
  week.forEach((d, c) => {
    const t = rot.get(d);
    const last = out.at(-1);
    if (t && last && last.title === t && last.e === c) last.e = c + 1;
    else if (t) out.push({ title: t, cat: categoryOf(t), s: c, e: c + 1 });
  });
  return out;
}

/** Weekday rotations usually flip on (0 = Sunday), or null with too few blocks. */
export function flipWeekday(blocks: Block[]): number | null {
  if (blocks.length < 3) return null;
  const n = new Array(7).fill(0) as number[];
  blocks.slice(1).forEach((b) => n[parseDate(b.start).getDay()]++);
  const max = Math.max(...n);
  return max >= (blocks.length - 1) / 2 ? n.indexOf(max) : null;
}

/** Shift titles on a block with counts, most frequent first, and logged hours if any. */
export function blockShifts(b: Block, items: Map<string, DayItem[]>): { shifts: [string, number][]; places: string[]; hours: number | null; count: number } {
  const counts = new Map<string, number>(), places = new Set<string>();
  let hours: number | null = null, count = 0;
  eachDay(b.start, b.end, (d) => (items.get(d) ?? []).filter((it) => it.source !== "CQ OS").forEach((it) => {
    count++;
    counts.set(it.title, (counts.get(it.title) ?? 0) + 1);
    if (it.location) places.add(it.location);
    if (typeof it.hours === "number") hours = (hours ?? 0) + it.hours;
  }));
  return { shifts: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), places: [...places], hours, count };
}
