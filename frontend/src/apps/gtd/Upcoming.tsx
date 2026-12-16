import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { TaskRow } from "../../components/TaskRow";
import { Empty } from "../../components/ui";
import { useBackend } from "../../core/backend";
import { buildAgenda, type CalendarItem } from "../../core/calendar";
import { addDays, isoDate, parseDate, shortDate } from "../../core/dates";
import { clockLabel, dayLabel } from "../../core/quickAdd";
import { useCollection } from "../../core/store";
import { residencyCalendar } from "../comms/residencyCalendar";

const DAYS = 14;
/** Calendars shown beside tasks. Google (or our own calendar) joins by being added here. */
const SOURCES = [residencyCalendar];

function useCalendarItems(today: string) {
  const backend = useBackend();
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    if (!backend.ok) return;
    void Promise.allSettled(SOURCES.map((s) => s.list(today, isoDate(addDays(today, DAYS - 1))))).then((rs) => {
      if (!live) return;
      setItems(rs.flatMap((r) => (r.status === "fulfilled" ? r.value : [])));
      setFailed(SOURCES.filter((_, i) => rs[i].status === "rejected").map((s) => s.name));
    });
    return () => { live = false; };
  }, [backend.ok, today]);
  return { items, failed };
}

/** Tasks by day, between the shifts and events of that day. */
export function Upcoming() {
  const [tasks] = useCollection("tasks");
  const today = isoDate();
  const { items, failed } = useCalendarItems(today);
  const a = buildAgenda(tasks, items, today, DAYS);
  return (
    <div className="agenda">
      {a.overdue.length > 0 && (
        <section className="agenda-day late" aria-label="Overdue">
          <h2>Overdue</h2>
          <ul className="list gtasks-list">{a.overdue.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
        </section>
      )}
      {a.days.map((d) => (
        <section key={d.day} className="agenda-day" aria-label={dayLabel(d.day)}>
          <h2>{dayLabel(d.day)}<span>{parseDate(d.day).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></h2>
          {d.items.length > 0 && (
            <ul className="agenda-items">
              {d.items.map((e) => (
                <li key={e.uid}><time>{e.start ? `${clockLabel(e.start)}${e.end ? ` – ${clockLabel(e.end)}` : ""}` : e.lastDay ? `Through ${shortDate(e.lastDay)}` : "All day"}</time><b>{e.title}</b><span className="tiny muted">{[e.location, e.source].filter(Boolean).join(" · ")}</span></li>
              ))}
            </ul>
          )}
          {d.tasks.length + d.deadlines.length > 0
            ? <ul className="list gtasks-list">{[...d.tasks, ...d.deadlines].map((t) => <TaskRow key={t.id} task={t} />)}</ul>
            : d.day === today && <Empty>Nothing planned for today.</Empty>}
        </section>
      ))}
      {a.later.length > 0 && (
        <section className="agenda-day" aria-label="Later">
          <h2>Later</h2>
          <ul className="list gtasks-list">{a.later.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
        </section>
      )}
      {failed.length > 0 && <p className="tiny muted"><Icon name="AlertTriangle" size={12} /> Couldn’t read {failed.join(", ")}.</p>}
      <p className="tiny muted agenda-foot">Google Calendar events aren’t shown here yet.</p>
    </div>
  );
}
