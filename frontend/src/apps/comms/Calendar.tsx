import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { PageHead, Panel } from "../../components/ui";
import { addDays } from "../../core/dates";
import { useCollection } from "../../core/store";
import { parseGoogleCalendarEmbed } from "./googleEmbed";
import { usePhone } from "../../core/usePhone";
import { Upcoming } from "../gtd/Upcoming";
import { ShareDaysOff } from "./ShareDaysOff";
import { useBackend } from "../../core/backend";
import { BlockScheduleSection, GOOGLE_CALENDAR_URL } from "./BlockSchedule";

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

/** Calendar page: Google Calendar inline; the residency block schedule folded underneath (opens on click, remembered). */
export default function Calendar() {
  const [settings, setSettings] = useCollection("settings");
  const [setupOpen, setSetupOpen] = useState(false);
  const embed = settings.googleCalendarEmbed;
  // Phone browsers block the sign-in Google's embedded calendar needs, so a phone gets the day-by-day list instead.
  const phone = usePhone();
  const backend = useBackend();
  const [params, setParams] = useSearchParams();
  const sharing = backend.ok && params.get("share") === "1";
  const residencyOpen = !!settings.calendarResidencyOpen;
  return (
    <div className="page gcal-page">
      <PageHead title="Calendar" icon="CalendarDays"
        actions={<>
          {backend.ok && <button className="btn btn-ghost" aria-expanded={sharing} onClick={() => setParams(sharing ? {} : { share: "1" }, { replace: true })}><Icon name="Share2" size={14} />Share days off</button>}
          <a className="btn btn-ghost" href={GOOGLE_CALENDAR_URL} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />Open in Google</a>
          {embed && !setupOpen && !phone && <button className="btn btn-ghost" onClick={() => setSetupOpen(true)}><Icon name="Settings" size={14} />Change</button>}
        </>} />
      {sharing && <ShareDaysOff onClose={() => setParams({}, { replace: true })} />}
      {phone ? <Upcoming /> : !embed || setupOpen
        ? <GoogleSetup current={embed} onDone={() => setSetupOpen(false)} />
        : <iframe className="gcal-frame" src={embed} title="Google Calendar" />}
      <details className="cal-residency" open={residencyOpen}
        onToggle={(e) => { const open = (e.currentTarget as HTMLDetailsElement).open; if (open !== residencyOpen) setSettings((s) => ({ ...s, calendarResidencyOpen: open || undefined })); }}>
        <summary><Icon name="Stethoscope" size={14} />Residency block schedule <span className="tiny muted">New Innovations</span></summary>
        {residencyOpen && <BlockScheduleSection embedded />}
      </details>
    </div>
  );
}
