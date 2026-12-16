// The seam between tasks and calendars. Everything on a timeline (a planned task, a shift, later a
// Google or self-hosted event) becomes one `CalendarItem`; a calendar is a `CalendarSource` that
// returns them. Nothing else in CQ OS knows which calendar is behind it, so replacing Google with
// our own calendar means adding a source, not changing tasks. Tasks stay the source of truth for
// tasks; other calendars' events are read, never copied (CLAUDE.md rules 5 and 6).
import { addDays, isoDate, parseDate } from "./dates";
import type { Task } from "./types";

export interface CalendarItem {
  /** Stable across calendars: an event's iCalendar UID, or a task's id. */
  uid: string;
  title: string;
  /** Local day, "YYYY-MM-DD". */
  day: string;
  /** Last day, for all-day items longer than one day. */
  lastDay?: string;
  /** "HH:MM"; unset = all day. */
  start?: string;
  end?: string;
  location?: string;
  /** Which calendar it came from, shown next to it. */
  source: string;
}

export interface CalendarSource {
  id: string;
  name: string;
  /** Items touching the days from..to. Throws when the calendar can't be read. */
  list(from: string, to: string): Promise<CalendarItem[]>;
}

export const DEFAULT_MINUTES = 30;

const OPEN = new Set<Task["status"]>(["inbox", "next", "waiting", "scheduled"]);

/** The day a task sits on in the plan: the day you picked, or the day a deferred task comes back. */
export function taskDay(t: Task): string | undefined {
  return t.doOn ?? (t.status === "scheduled" ? t.deferUntil : undefined);
}

export interface AgendaDay { day: string; items: CalendarItem[]; tasks: Task[]; deadlines: Task[] }
export interface Agenda { overdue: Task[]; days: AgendaDay[]; later: Task[] }

const byPlan = (a: Task, b: Task) => (a.doAt ?? "99").localeCompare(b.doAt ?? "99") || (a.rank ?? 0) - (b.rank ?? 0);

/** Tasks and calendar items by day: what slipped, the next `count` days (today always, others when they hold something), and later. Pure. */
export function buildAgenda(tasks: Task[], items: CalendarItem[], today = isoDate(), count = 14): Agenda {
  const open = tasks.filter((t) => OPEN.has(t.status));
  const end = isoDate(addDays(today, count - 1));
  const dated = open.filter(taskDay);
  const late = (t: Task) => (taskDay(t) ?? today) < today || (!!t.due && t.due < today);
  const days = Array.from({ length: count }, (_, i): AgendaDay => {
    const day = isoDate(addDays(today, i));
    return {
      day,
      // Something that runs for days is listed once: on its first day, or today if it already started.
      items: items.filter((e) => e.day === day || (day === today && !!e.lastDay && e.day < day && e.lastDay >= day)).sort((a, b) => (a.start ?? "").localeCompare(b.start ?? "")),
      tasks: dated.filter((t) => taskDay(t) === day && !late(t)).sort(byPlan),
      deadlines: open.filter((t) => t.due === day && taskDay(t) !== day && !late(t)),
    };
  }).filter((d) => d.day === today || d.items.length || d.tasks.length || d.deadlines.length);
  const key = (t: Task) => taskDay(t) ?? t.due ?? "";
  return {
    overdue: open.filter(late).sort((a, b) => key(a).localeCompare(key(b)) || byPlan(a, b)),
    days,
    later: open.filter((t) => !late(t) && (taskDay(t) ? taskDay(t)! > end : !!t.due && t.due > end)).sort((a, b) => key(a).localeCompare(key(b)) || byPlan(a, b)),
  };
}

/** "HH:MM" plus minutes, with the days carried over: ["00:15", 1]. */
export function addMinutes(hm: string, minutes: number): [string, number] {
  const [h, m] = hm.split(":").map(Number);
  const total = h * 60 + m + minutes;
  const at = total % 1440;
  return [`${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`, Math.floor(total / 1440)];
}

/**
 * Google Calendar's own "new event" page, filled in from a task. Works on any device signed in to
 * Google with no setup; the person presses Save there. The event is then Google's: later changes to
 * the task don't reach it.
 */
export function googleEventUrl(t: Task): string | null {
  const day = taskDay(t);
  if (!day) return null;
  const d = (iso: string) => iso.replace(/-/g, "");
  const clock = (hm: string) => `${hm.replace(":", "")}00`;
  let dates = `${d(day)}/${d(isoDate(addDays(day, 1)))}`;
  if (t.doAt) {
    const [end, over] = addMinutes(t.doAt, t.minutes ?? DEFAULT_MINUTES);
    dates = `${d(day)}T${clock(t.doAt)}/${d(isoDate(addDays(parseDate(day), over)))}T${clock(end)}`;
  }
  const p = new URLSearchParams({ action: "TEMPLATE", text: t.title, dates });
  if (t.doAt && t.zone) p.set("ctz", t.zone);
  if (t.notes) p.set("details", t.notes.slice(0, 1500));
  if (t.repeat) p.set("recur", `RRULE:${t.repeat}`);
  return `https://calendar.google.com/calendar/render?${p}`;
}
