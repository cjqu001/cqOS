import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { MockBanner, PageHead, Panel, Seg } from "../../components/ui";
import { addDays, isoDate, timeLabel, uid } from "../../core/dates";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";
import { parseGoogleCalendarEmbed } from "./googleEmbed";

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

/** One-time setup: paste Google's Public URL, embed code or calendar ID. */
function GoogleSetup({ current, onDone }: { current?: string; onDone: () => void }) {
  const [, setSettings] = useCollection("settings");
  const [value, setValue] = useState(current ?? "");
  const [error, setError] = useState("");
  const save = () => {
    const r = parseGoogleCalendarEmbed(value, Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (!r.ok) { setError(r.error); return; }
    setSettings((s) => ({ ...s, googleCalendarEmbed: r.url, calendarSource: "google" }));
    onDone();
  };
  return (
    <Panel title="Show your Google Calendar here" icon="CalendarDays">
      <ol className="small gcal-steps">
        <li>Open <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer">Google Calendar settings</a> and click your calendar under <b>Settings for my calendars</b>.</li>
        <li>Scroll to <b>Integrate calendar</b> and copy the <b>Public URL</b> (or the whole <b>Embed code</b>, or the <b>Calendar ID</b>).</li>
        <li>Paste it below. Not the “Secret address in iCal format”: that one works like a password.</li>
      </ol>
      <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input className="input grow" autoFocus aria-label="Google Calendar address" placeholder="https://calendar.google.com/calendar/embed?src=…" value={value}
          onChange={(e) => { setValue(e.target.value); setError(""); }} />
        <button className="btn btn-primary" type="submit">Show calendar</button>
        {current && <button className="btn" type="button" onClick={onDone}>Cancel</button>}
        {current && <button className="btn btn-ghost btn-danger" type="button" onClick={() => { setSettings((s) => ({ ...s, googleCalendarEmbed: undefined })); setValue(""); }}>Remove</button>}
      </form>
      {error && <p className="small" role="alert" style={{ color: "var(--red)", marginTop: 6 }}>{error}</p>}
      <p className="tiny muted" style={{ marginTop: 8 }}>Google draws the calendar inside CQ OS. It shows your events only in a browser where you’re signed in to Google, and nothing is copied into CQ OS. Copying the Public URL does not make your calendar public.</p>
    </Panel>
  );
}

export default function Calendar() {
  const [settings, setSettings] = useCollection("settings");
  const [params, setParams] = useSearchParams();
  const [setupOpen, setSetupOpen] = useState(false);
  const embed = settings.googleCalendarEmbed;
  const wantGoogle = params.get("source") === "google";
  useEffect(() => {
    if (!wantGoogle) return;
    if (settings.calendarSource !== "google") setSettings((s) => ({ ...s, calendarSource: "google" }));
    setParams({}, { replace: true });
  }, [wantGoogle, settings.calendarSource, setSettings, setParams]);
  const source = (wantGoogle || settings.calendarSource === "google") ? "google" : "cqos";
  const setSource = (v: "google" | "cqos") => setSettings((s) => ({ ...s, calendarSource: v }));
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

  if (source === "google") {
    return (
      <div className="page gcal-page">
        <PageHead title="Calendar" icon="CalendarDays"
          actions={<>
            {embed && !setupOpen && <>
              <a className="btn btn-ghost" href="https://calendar.google.com/calendar/r" target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />Open in Google</a>
              <button className="btn btn-ghost" onClick={() => setSetupOpen(true)}><Icon name="Settings" size={14} />Change</button>
            </>}
            <Seg label="Calendar source" value={source} onChange={setSource} items={[{ id: "google", label: "Google" }, { id: "cqos", label: "CQ OS" }]} />
          </>} />
        {!embed || setupOpen
          ? <GoogleSetup current={embed} onDone={() => setSetupOpen(false)} />
          : <iframe className="gcal-frame" src={embed} title="Google Calendar" />}
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead title="Calendar" icon="CalendarDays" sub="Unified view of Google Calendar and Outlook calendars."
        actions={<>
          <Seg label="Calendar source" value={source} onChange={setSource} items={[{ id: "google", label: "Google" }, { id: "cqos", label: "CQ OS" }]} />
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
