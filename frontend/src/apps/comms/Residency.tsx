// Residency schedule: New Innovations is the source of truth. The CQ OS backend
// reads its iCalendar feed and keeps an archive (the feed only carries "last week
// through the next five months"), so the whole residency stays visible. Every
// event says where it came from; gaps are shown, never filled in.
import { useState } from "react";
import { Panel } from "../../components/ui";
import { apiBase } from "../../core/backend";
import { addDays, isoDate } from "../../core/dates";

export interface ResidencyEvent {
  uid: string;
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
  location?: string;
  source: string;
  seen?: string;
  /** Link back to the copy it was imported from (source of truth stays there). */
  ref?: string;
  /** Logged duty hours, for events from a New Innovations duty-hours log. */
  hours?: number;
}

export interface ResidencyState {
  configured: boolean;
  feed: { name: string; lastSync?: string; lastError?: string; coverageStart?: string };
  sources: Record<string, number>;
  events: ResidencyEvent[];
}

export const RESIDENCY_START = "2026-07-01";
export const FEED_SOURCE = "New Innovations";

/** Duty-hours logs exported from New Innovations are labelled "New Innovations duty-hours log (…)". */
const isHoursLog = (source: string) => source.startsWith("New Innovations duty-hours");

export function sourceColor(source: string): string {
  if (source === FEED_SOURCE) return "var(--accent)";
  if (isHoursLog(source)) return "var(--violet)";
  if (source.startsWith("Google")) return "var(--blue)";
  return "var(--slate)";
}

/** Short label shown next to each event. */
export function sourceShort(source: string): string {
  if (source === FEED_SOURCE) return "NI";
  if (isHoursLog(source)) return "NI hours log";
  if (source.startsWith("Google")) return "Google copy";
  return source;
}

/** Logged duty hours in a month, or null when none of its events come from an hours log. */
export function monthHours(m: MonthGroup): number | null {
  const logged = m.days.flatMap((d) => d.events).filter((e) => typeof e.hours === "number");
  return logged.length ? logged.reduce((t, e) => t + (e.hours ?? 0), 0) : null;
}

/** All-day iCal events end on the day *after* the last day. */
export function lastDay(e: Pick<ResidencyEvent, "start" | "end" | "allDay">): string {
  if (!e.allDay) return isoDate(new Date(e.end));
  const end = e.end.slice(0, 10);
  return end > e.start.slice(0, 10) ? isoDate(addDays(end, -1)) : end;
}

/** A rotation block: an all-day event longer than a day. */
export function isBlock(e: ResidencyEvent): boolean {
  return !!e.allDay && lastDay(e) > e.start.slice(0, 10);
}

/** Local calendar day an event starts on. */
export function dayOf(e: Pick<ResidencyEvent, "start" | "allDay">): string {
  return e.allDay ? e.start.slice(0, 10) : isoDate(new Date(e.start));
}

/** The stretch from the start of residency to the first known event, if any. */
export function scheduleGap(events: ResidencyEvent[], from = RESIDENCY_START, today = isoDate()): { from: string; to: string } | null {
  const first = events.map(dayOf).sort()[0];
  const end = first ?? today;
  if (end <= from) return null;
  return { from, to: isoDate(addDays(end, -1)) };
}

export interface MonthGroup { month: string; blocks: ResidencyEvent[]; days: { day: string; events: ResidencyEvent[] }[] }

/** Months from the start of residency (or an earlier first event) to the last event; blocks listed once per month they touch. */
export function groupByMonth(events: ResidencyEvent[], from = RESIDENCY_START): MonthGroup[] {
  from = events.map(dayOf).reduce((m, d) => (d < m ? d : m), from);
  const lastKnown = events.reduce((m, e) => (lastDay(e) > m ? lastDay(e) : m), from);
  const months: MonthGroup[] = [];
  for (let d = new Date(`${from.slice(0, 7)}-01T00:00:00`); isoDate(d).slice(0, 7) <= lastKnown.slice(0, 7); d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const m = isoDate(d).slice(0, 7);
    const blocks = events.filter((e) => isBlock(e) && e.start.slice(0, 7) <= m && lastDay(e).slice(0, 7) >= m);
    const byDay = new Map<string, ResidencyEvent[]>();
    events.filter((e) => !isBlock(e) && dayOf(e).slice(0, 7) === m).forEach((e) => {
      const k = dayOf(e);
      byDay.set(k, [...(byDay.get(k) ?? []), e]);
    });
    const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, evs]) => ({ day, events: evs.sort((a, b) => a.start.localeCompare(b.start)) }));
    months.push({ month: m, blocks, days });
  }
  return months;
}


/** Paste the New Innovations iCalendar link; only the backend keeps it. */
export function FeedSetup({ onSaved, onCancel }: { onSaved: (s: ResidencyState) => void; onCancel?: () => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch(`${apiBase()}/api/calendar/residency/feed`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url.trim() }) });
      const body = await r.json();
      if (!r.ok) { setError(body.detail ?? "The backend didn’t accept that link."); return; }
      onSaved(body as ResidencyState);
    } catch { setError("Couldn’t reach the CQ OS backend."); } finally { setBusy(false); }
  };
  return (
    <Panel title="Connect your New Innovations schedule" icon="Link2">
      <ol className="small gcal-steps">
        <li>In New Innovations open <b>Schedules → iCalendar Configuration</b>.</li>
        <li>Copy the link under <b>iCalendar Subscription Link</b> (it ends in <code>.ics</code>) and paste it below.</li>
      </ol>
      <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <input className="input grow" autoFocus aria-label="New Innovations iCalendar link" placeholder="https://www.new-innov.com/ical/…/….ics" value={url} onChange={(e) => { setUrl(e.target.value); setError(""); }} />
        <button className="btn btn-primary" type="submit" disabled={busy || !url.trim()}>{busy ? "Reading…" : "Connect"}</button>
        {onCancel && <button className="btn" type="button" onClick={onCancel}>Cancel</button>}
      </form>
      {error && <p className="small" role="alert" style={{ color: "var(--red)", marginTop: 6 }}>{error}</p>}
      <p className="tiny muted" style={{ marginTop: 8 }}>The link works like a password, so only the CQ OS backend keeps it (in its private data folder). It is never stored in the browser, synced or published.</p>
    </Panel>
  );
}
