import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { Ring } from "./ui";
import { isoDate, lastNDays, parseDate } from "../core/dates";
import { addToDay, cellLabel, logHabit, nextCheckEdit, type HabitEdit } from "../core/habitFeed";
import { useOS } from "../core/os";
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
 * Last-N-days habit grid. With `habits` from the live Habit Tracker feed, cells show
 * the logged value and clicking one writes back to the tracker (checkbox habits cycle
 * ✓ → missed → blank; counted habits open a small editor). Without it, the local mock
 * habits are shown and can be ticked.
 */
export function HabitWidget({ days = 7, habits: given, live = false, onOpen }: { days?: number; habits?: Habit[]; live?: boolean; onOpen?: () => void }) {
  const [local] = useCollection("habits");
  const habits = given ?? local;
  const editor = useHabitEditor();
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
            Best streak: {best} day{best === 1 ? "" : "s"} · {live ? <>click a square or say “log pushups 10”{onOpen && <> · <button className="link-btn" onClick={onOpen}>open tracker</button></>}</> : "tap a square to log"}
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
          <HabitRow key={h.id} h={h} cols={cols} today={today} live={live} onEdit={editor.open} />
        ))}
      </div>
      {editor.node}
    </div>
  );
}

type OpenEditor = (h: Habit, d: string, el: HTMLElement) => void;

/** Click handling for live cells, shared by the dashboard widget and the Habits page. */
export function useHabitEditor(): { open: OpenEditor; node: ReactNode } {
  const os = useOS();
  const [ed, setEd] = useState<{ h: Habit; d: string; x: number; y: number } | null>(null);
  const save = async (h: Habit, d: string, edit: HabitEdit) => {
    setEd(null);
    if (h.trackerId === undefined) return;
    const res = await logHabit(h.trackerId, d, edit);
    if (!res.ok) os.toast(`Couldn’t save to Habit Tracker: ${res.error}`);
  };
  const open: OpenEditor = (h, d, el) => {
    if (h.inputType === "check") { void save(h, d, nextCheckEdit(h, d)); return; }
    const r = el.getBoundingClientRect();
    setEd({ h, d, x: r.left + r.width / 2, y: r.bottom + 6 });
  };
  const node = ed ? <HabitDayEditor key={`${ed.h.id}-${ed.d}`} {...ed} onSave={(e) => void save(ed.h, ed.d, e)} onClose={() => setEd(null)} /> : null;
  return { open, node };
}

const QUICK_ADD = [1, 5, 10];

function HabitDayEditor({ h, d, x, y, onSave, onClose }: { h: Habit; d: string; x: number; y: number; onSave: (e: HabitEdit) => void; onClose: () => void }) {
  const box = useRef<HTMLFormElement>(null);
  const current = h.values?.[d];
  const [value, setValue] = useState(current !== undefined && !h.missed?.[d] ? String(current) : "");
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [onClose]);
  const width = 230;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, x - width / 2));
  const top = Math.min(window.innerHeight - 186, y);
  const base = h.missed?.[d] ? 0 : current ?? 0;
  const addTotal = (k: number) => { const e = addToDay(h, d, k); return "value" in e ? e.value : base; };
  const n = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(n) && n >= 0;
  return (
    <form ref={box} className="habit-editor" style={{ left, top, width }} role="dialog" aria-label={`Log ${h.name}`}
      onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ value: n }); }}>
      <div className="small" style={{ fontWeight: 620 }}>{h.name}</div>
      <div className="tiny muted">{parseDate(d).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}{h.unit ? ` · ${h.unit}` : ""}</div>
      <div className="row" style={{ gap: 6, marginTop: 8 }}>
        <input className="input" type="number" inputMode="decimal" min={0} step="any" autoFocus value={value}
          onChange={(e) => setValue(e.target.value)} aria-label={`${h.name} value`} style={{ width: 90 }} />
        <button className="btn btn-primary btn-sm" type="submit" disabled={!valid}>Save</button>
      </div>
      <div className="row" style={{ gap: 6, marginTop: 6 }} role="group" aria-label="Add to today’s total">
        {QUICK_ADD.map((k) => (
          <button key={k} className="btn btn-sm" type="button" title={`Add ${k} to ${base} → ${addTotal(k)}`} onClick={() => onSave(addToDay(h, d, k))}>+{k}</button>
        ))}
      </div>
      <div className="row" style={{ gap: 6, marginTop: 6 }}>
        <button className="btn btn-sm" type="button" onClick={() => onSave({ missed: true })}>Missed</button>
        <button className="btn btn-sm" type="button" onClick={() => onSave({ clear: true })} disabled={current === undefined}>Clear</button>
      </div>
    </form>
  );
}

export function LiveCell({ h, d, today, size, onEdit }: { h: Habit; d: string; today: string; size?: number; onEdit?: OpenEditor }) {
  const c = cellLabel(h, d);
  const what = c.tone === "missed" ? "missed" : c.tone === "empty" ? "nothing logged" : `${h.values?.[d]}${h.unit && h.inputType !== "check" ? ` ${h.unit}` : ""}`;
  const label = `${h.name} on ${d}: ${what}`;
  const cls = `habit-cell live t-${c.tone} ${d === today ? "today" : ""}`;
  const style = size ? { width: size, height: size } : undefined;
  if (!onEdit) return <span role="gridcell" className={cls} style={style} title={label} aria-label={label}>{c.text}</span>;
  return (
    <button type="button" className={`${cls} editable`} style={style} title={`${label} — click to ${h.inputType === "check" ? "change" : "edit"}`} aria-label={label}
      onClick={(e) => onEdit(h, d, e.currentTarget)}>
      {c.text}
    </button>
  );
}

function HabitRow({ h, cols, today, live, onEdit }: { h: Habit; cols: string[]; today: string; live: boolean; onEdit: OpenEditor }) {
  return (
    <>
      <span className="row truncate" style={{ gap: 7 }}>
        {live && h.color ? <i className="habit-dot" style={{ background: h.color }} /> : <Icon name={h.icon} size={14} className="muted" />}
        <span className="truncate" title={h.name}>{h.name}</span>
      </span>
      {cols.map((d) => live ? <LiveCell key={d} h={h} d={d} today={today} onEdit={onEdit} /> : (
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
