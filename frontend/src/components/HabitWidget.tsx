import { Icon } from "./Icon";
import { Ring } from "./ui";
import { isoDate, lastNDays, parseDate } from "../core/dates";
import { store, useCollection } from "../core/store";
import type { Habit } from "../core/types";

export function toggleHabit(id: string, day: string) {
  store.set("habits", (hs) => hs.map((h) => (h.id === id ? { ...h, log: { ...h.log, [day]: !h.log[day] } } : h)));
}

export function streak(h: Habit): number {
  let n = 0;
  const days = lastNDays(400).reverse();
  // Today not yet done doesn't break the streak.
  let i = h.log[days[0]] ? 0 : 1;
  for (; i < days.length && h.log[days[i]]; i++) n++;
  return n;
}

export function weekRate(h: Habit): number {
  const days = lastNDays(7);
  return days.filter((d) => h.log[d]).length / Math.max(1, Math.min(7, h.targetPerWeek));
}

export function HabitWidget({ days = 7 }: { days?: number }) {
  const [habits] = useCollection("habits");
  const today = isoDate();
  const cols = lastNDays(days);
  const doneToday = habits.filter((h) => h.log[today]).length;
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 12 }}>
        <Ring value={habits.length ? doneToday / habits.length : 0} size={52} stroke={5} label={`${doneToday}/${habits.length}`} />
        <div className="grow">
          <div style={{ fontWeight: 620 }}>{doneToday === habits.length ? "All habits done today" : `${habits.length - doneToday} habit${habits.length - doneToday === 1 ? "" : "s"} left today`}</div>
          <div className="small muted">Best streak: {Math.max(0, ...habits.map(streak))} days · tap a square to log</div>
        </div>
      </div>
      <div className="habit-grid" role="grid" aria-label="Habit log, last 7 days">
        <span />
        {cols.map((d) => (
          <span key={d} className="tiny muted" style={{ textAlign: "center", fontWeight: d === today ? 700 : 500, color: d === today ? "var(--accent-text)" : undefined }}>
            {parseDate(d).toLocaleDateString(undefined, { weekday: "narrow" })}
          </span>
        ))}
        <span className="tiny muted" style={{ textAlign: "right" }}>streak</span>
        {habits.map((h) => (
          <HabitRow key={h.id} h={h} cols={cols} today={today} />
        ))}
      </div>
    </div>
  );
}

function HabitRow({ h, cols, today }: { h: Habit; cols: string[]; today: string }) {
  return (
    <>
      <span className="row truncate" style={{ gap: 7 }}><Icon name={h.icon} size={14} className="muted" /><span className="truncate">{h.name}</span></span>
      {cols.map((d) => (
        <button
          key={d}
          className={`habit-cell ${h.log[d] ? "on" : ""} ${d === today ? "today" : ""}`}
          onClick={() => toggleHabit(h.id, d)}
          aria-label={`${h.name} on ${d}: ${h.log[d] ? "done" : "not done"}`}
          aria-pressed={!!h.log[d]}
        >
          <Icon name="Check" size={12} strokeWidth={3} />
        </button>
      ))}
      <span className="small num" style={{ textAlign: "right", fontWeight: 600 }}>{streak(h)}d</span>
    </>
  );
}
