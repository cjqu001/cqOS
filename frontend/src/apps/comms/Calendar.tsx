import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { PageHead, Panel, Seg } from "../../components/ui";
import { addDays } from "../../core/dates";
import { store, useCollection } from "../../core/store";
import { parseGoogleCalendarEmbed } from "./googleEmbed";
import { ResidencySchedule } from "./Residency";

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
    setSettings((s) => ({ ...s, googleCalendarEmbed: r.url }));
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
  const [setupOpen, setSetupOpen] = useState(false);
  const embed = settings.googleCalendarEmbed;
  const [params, setParams] = useSearchParams();
  const asked = params.get("view");
  useEffect(() => {
    if (asked !== "google" && asked !== "residency") return;
    if (store.get("settings").calendarView !== asked) store.set("settings", (s) => ({ ...s, calendarView: asked }));
    setParams({}, { replace: true });
  }, [asked, setParams]);
  const view = asked === "google" || asked === "residency" ? asked : settings.calendarView ?? "residency";
  return (
    <div className={`page${view === "google" ? " gcal-page" : ""}`}>
      <PageHead title="Calendar" icon="CalendarDays"
        sub={view === "residency" ? "Residency schedule from New Innovations, since July 2026" : undefined}
        actions={<>
          {view === "google" && embed && !setupOpen && <>
            <a className="btn btn-ghost" href="https://calendar.google.com/calendar/r" target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />Open in Google</a>
            <button className="btn btn-ghost" onClick={() => setSetupOpen(true)}><Icon name="Settings" size={14} />Change</button>
          </>}
          <Seg label="Calendar view" value={view} onChange={(v) => setSettings((s) => ({ ...s, calendarView: v }))}
            items={[{ id: "residency", label: "Residency" }, { id: "google", label: "Google" }]} />
        </>} />
      {view === "residency"
        ? <ResidencySchedule />
        : !embed || setupOpen
          ? <GoogleSetup current={embed} onDone={() => setSetupOpen(false)} />
          : <iframe className="gcal-frame" src={embed} title="Google Calendar" />}
    </div>
  );
}
