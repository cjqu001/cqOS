import { apiBase } from "../../core/backend";
import { isoDate } from "../../core/dates";
import type { CalendarItem, CalendarSource } from "../../core/calendar";
import { dayOf, isBlock, lastDay, sourceShort, type ResidencyEvent, type ResidencyState } from "./Residency";

const clock = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

export function residencyItem(e: ResidencyEvent): CalendarItem {
  // Days off arrive as midnight to midnight.
  const wholeDay = e.allDay || (clock(e.start) === "00:00" && clock(e.end) === "00:00");
  return {
    uid: e.uid, title: e.title, day: dayOf(e), source: sourceShort(e.source),
    ...(isBlock(e) ? { lastDay: lastDay(e) } : {}),
    ...(wholeDay ? {} : { start: clock(e.start), end: clock(e.end) }),
    ...(e.location ? { location: e.location } : {}),
  };
}

/** The New Innovations schedule as a calendar (read-only; the backend keeps the feed address). */
export const residencyCalendar: CalendarSource = {
  id: "new-innovations",
  name: "New Innovations",
  async list(from, to) {
    const r = await fetch(`${apiBase()}/api/calendar/residency`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const s = (await r.json()) as ResidencyState;
    return s.events.filter((e) => dayOf(e) <= to && (e.allDay ? lastDay(e) : isoDate(new Date(e.start))) >= from).map(residencyItem);
  },
};
