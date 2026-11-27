import { Icon } from "./Icon";
import { Ring } from "./ui";
import { isoDate, lastNDays, parseDate } from "../core/dates";
import { cellLabel } from "../core/habitFeed";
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

/**
 * Last-N-days habit grid. With `habits` from the live Habit Tracker feed the cells
 * are read-only and show the logged value; logging happens in the tracker itself
 * (`onOpen`). Without it, the local mock habits are shown and can be ticked.
 */
export function HabitWidget({ days = 7, habits: given, live = false, onOpen }: { days?: number; habits?: Habit[]; live?: boolean; onOpen?: () => void }) {
  const [local] = useCollection("habits");
  const habits = given ?? local;
  const today = isoDate();
  const cols = lastNDays(days);
  const doneToday = habits.filter((h) => h.log[today]).length;
  const left = habits.length - doneToday;
  const best = Math.max(0, ...habits.map(streak));
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 12 }}>
        <Ring value={habits.length ? doneToday / habits.length : 0} size={52} stroke={5} label={`${doneToday}/${habits.length}`} />
        <div className="grow">
          <div style={{ fontWeight: 620 }}>{left === 0 ? "All habits done today" : `${left} habit${left === 1 ? "" : "s"} left today`}</div>
          <div className="small muted">
            Best streak: {best} day{best === 1 ? "" : "s"} ·{" "}
            {live ? (onOpen ? <button className="link-btn" onClick={onOpen}>log in Habit Tracker</button> : "log in Habit Tracker") : "tap a square to log"}
          </div>
        </div>
      </div>
      <div className="habit-grid" role="grid" aria-label={`Habit log, last ${days} days`}>
        <span />
        {cols.map((d) => (
          <span key={d} className="tiny muted" style={{ textAlign: "center", fontWeight: d === today ? 700 : 500, color: d === today ? "var(--accent-text)" : undefined }}>
            {parseDate(d).toLocaleDateString(undefined, { weekday: "narrow" })}
          </span>
        ))}
        <span className="tiny muted" style={{ textAlign: "right" }}>streak</span>
        {habits.map((h) => (
          <HabitRow key={h.id} h={h} cols={cols} today={today} live={live} />
        ))}
      </div>
    </div>
  );
}

export function LiveCell({ h, d, today, size }: { h: Habit; d: string; today: string; size?: number }) {
  const c = cellLabel(h, d);
  const what = c.tone === "missed" ? "missed" : c.tone === "empty" ? "nothing logged" : `${h.values?.[d]}${h.unit && h.inputType !== "check" ? ` ${h.unit}` : ""}`;
  return (
    <span
      role="gridcell"
      className={`habit-cell live t-${c.tone} ${d === today ? "today" : ""}`}
      style={size ? { width: size, height: size } : undefined}
      title={`${h.name} · ${d}: ${what}`}
      aria-label={`${h.name} on ${d}: ${what}`}
    >
      {c.text}
    </span>
  );
}

function HabitRow({ h, cols, today, live }: { h: Habit; cols: string[]; today: string; live: boolean }) {
  return (
    <>
      <span className="row truncate" style={{ gap: 7 }}>
        {live && h.color ? <i className="habit-dot" style={{ background: h.color }} /> : <Icon name={h.icon} size={14} className="muted" />}
        <span className="truncate" title={h.name}>{h.name}</span>
      </span>
      {cols.map((d) => live ? <LiveCell key={d} h={h} d={d} today={today} /> : (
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
