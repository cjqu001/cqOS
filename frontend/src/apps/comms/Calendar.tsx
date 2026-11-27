import { useState } from "react";
import { Icon } from "../../components/Icon";
import { MockBanner, PageHead, Panel, Seg } from "../../components/ui";
import { addDays, isoDate, timeLabel, uid } from "../../core/dates";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";

const START_H = 7;
const END_H = 21;
const PX = 44; // per hour

export function calendarColor(cal: string): string {
  if (cal.startsWith("Google")) return "var(--blue)";
  if (cal.includes("Clinic")) return "var(--accent)";
  if (cal.includes("Residency")) return "var(--violet)";
  if (cal.includes("Department")) return "var(--amber)";
  return "var(--slate)";
}

/** First free slot of `minutes` today/tomorrow between 8:00 and 18:00. */
export function findFreeSlot(events: { start: string; end: string }[], minutes: number, from = new Date()): Date {
  for (let day = 0; day < 7; day++) {
    const d = addDays(from, day);
    for (let h = 8; h < 18; h += 0.5) {
      const s = new Date(d); s.setHours(Math.floor(h), (h % 1) * 60, 0, 0);
      if (s.getTime() < from.getTime()) continue;
      const e = new Date(s.getTime() + minutes * 60000);
      if (e.getHours() > 18 || (e.getHours() === 18 && e.getMinutes() > 0)) break;
      const clash = events.some((ev) => new Date(ev.start) < e && new Date(ev.end) > s);
      if (!clash) return s;
    }
  }
  return from;
}

export default function Calendar() {
  const [events] = useCollection("events");
  const [tasks] = useCollection("tasks");
  const os = useOS();
  const [view, setView] = useState<"week" | "day" | "agenda">("week");
  const [offset, setOffset] = useState(0);
  const calendars = Array.from(new Set(events.map((e) => e.calendar)));
  const [hidden, setHidden] = useState<string[]>([]);
  const visible = events.filter((e) => !hidden.includes(e.calendar));

  const base = addDays(new Date(), offset * (view === "week" ? 7 : 1));
  const monday = addDays(base, -((base.getDay() + 6) % 7));
  const days = view === "week" ? Array.from({ length: 7 }, (_, i) => addDays(monday, i)) : [base];

  const block = (taskId: string) => {
    const t = tasks.find((x) => x.id === taskId);
    if (!t) return;
    const mins = t.minutes ?? 30;
    const s = findFreeSlot(events, mins);
    store.set("events", (es) => [...es, { id: uid("ev"), title: `⏱ ${t.title}`, start: s.toISOString(), end: new Date(s.getTime() + mins * 60000).toISOString(), calendar: "Google · Personal", projectId: t.projectId, source: "user" }]);
    os.toast(`Time blocked ${s.toLocaleDateString(undefined, { weekday: "short" })} ${timeLabel(s.toISOString())} for “${t.title}”`);
  };

  return (
    <div className="page">
      <PageHead title="Calendar" icon="CalendarDays" sub="Unified view of Google Calendar and Outlook calendars."
        actions={<>
          <button className="btn" onClick={() => setOffset((o) => o - 1)} aria-label="Previous"><Icon name="ChevronLeft" size={14} /></button>
          <button className="btn" onClick={() => setOffset(0)}>Today</button>
          <button className="btn" onClick={() => setOffset((o) => o + 1)} aria-label="Next"><Icon name="ChevronRight" size={14} /></button>
          <Seg label="Calendar view" value={view} onChange={setView} items={[{ id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "agenda", label: "Agenda" }]} />
        </>} />
      <div style={{ marginBottom: 12 }}><MockBanner>Mock adapters for Google Calendar and Outlook (Microsoft Graph). Events are synthetic; time blocks you create are saved locally.</MockBanner></div>
      <div className="grid side-main">
        <div className="col" style={{ gap: "var(--gap)" }}>
          <Panel title="Calendars" icon="Layers">
            <div className="col" style={{ gap: 6 }}>
              {calendars.map((c) => (
                <label key={c} className="check small"><input type="checkbox" checked={!hidden.includes(c)} onChange={(e) => setHidden((h) => e.target.checked ? h.filter((x) => x !== c) : [...h, c])} /><i className="dot" style={{ background: calendarColor(c) }} />{c}</label>
              ))}
            </div>
          </Panel>
          <Panel title="Time-block a next action" icon="AlarmClock" flush>
            <ul className="list">
              {tasks.filter((t) => t.status === "next" && (t.minutes ?? 0) >= 30).slice(0, 6).map((t) => (
                <li key={t.id} className="list-row small"><span className="grow truncate">{t.title}</span><span className="tiny muted">{t.minutes}m</span><button className="btn btn-sm" onClick={() => block(t.id)}>Block</button></li>
              ))}
            </ul>
          </Panel>
        </div>

        {view === "agenda" ? (
          <Panel title="Agenda — next 14 days" icon="List" flush>
            <ul className="list">
              {visible.filter((e) => new Date(e.end) > new Date()).sort((a, b) => a.start.localeCompare(b.start)).map((e) => (
                <li key={e.id} className="list-row small">
                  <span style={{ width: 110 }} className="muted">{new Date(e.start).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
                  <span className="num" style={{ width: 70 }}>{timeLabel(e.start)}</span>
                  <i className="dot" style={{ background: calendarColor(e.calendar) }} />
                  <span className="grow">{e.title}</span><span className="tiny muted">{e.location}</span>
                </li>
              ))}
            </ul>
          </Panel>
        ) : (
          <div className="panel" style={{ overflowX: "auto" }}>
            <div style={{ display: "grid", gridTemplateColumns: `52px repeat(${days.length}, minmax(${view === "week" ? 120 : 300}px, 1fr))`, minWidth: view === "week" ? 900 : 0 }}>
              <div />
              {days.map((d) => (
                <div key={d.toISOString()} className="small" style={{ padding: "8px 6px", borderLeft: "1px solid var(--border)", fontWeight: 600, color: isoDate(d) === isoDate() ? "var(--accent-text)" : undefined }}>
                  {d.toLocaleDateString(undefined, { weekday: "short" })} <span className="num">{d.getDate()}</span>
                </div>
              ))}
              <div style={{ position: "relative", height: (END_H - START_H) * PX }}>
                {Array.from({ length: END_H - START_H }, (_, i) => <span key={i} className="tiny muted num" style={{ position: "absolute", top: i * PX - 6, right: 6 }}>{((START_H + i + 11) % 12) + 1}{START_H + i < 12 ? "a" : "p"}</span>)}
              </div>
              {days.map((d) => {
                const dayEvents = visible.filter((e) => isoDate(new Date(e.start)) === isoDate(d));
                const now = new Date();
                return (
                  <div key={d.toISOString()} className="day-col" style={{ height: (END_H - START_H) * PX }}>
                    {Array.from({ length: END_H - START_H }, (_, i) => <div key={i} className="hour-line" style={{ top: i * PX }} />)}
                    {isoDate(d) === isoDate(now) && now.getHours() >= START_H && now.getHours() < END_H && <div style={{ position: "absolute", left: 0, right: 0, top: (now.getHours() + now.getMinutes() / 60 - START_H) * PX, borderTop: "2px solid var(--red)", zIndex: 2 }} />}
                    {dayEvents.map((e) => {
                      const s = new Date(e.start), en = new Date(e.end);
                      const top = Math.max(0, (s.getHours() + s.getMinutes() / 60 - START_H) * PX);
                      const h = Math.max(18, ((en.getTime() - s.getTime()) / 3_600_000) * PX - 2);
                      const c = calendarColor(e.calendar);
                      return (
                        <div key={e.id} className="cal-event" style={{ top, height: h, borderLeftColor: c, background: `color-mix(in srgb, ${c} 14%, var(--surface))` }} title={`${e.title} · ${e.calendar}`}>
                          <div style={{ fontWeight: 600 }} className="truncate">{e.title}</div>
                          {h > 30 && <div className="tiny muted">{timeLabel(e.start)} · {e.calendar.split("·")[1] ?? e.calendar}</div>}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
