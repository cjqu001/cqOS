import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { ReorderableTaskList } from "../../components/ReorderableTaskList";
import { TaskRow } from "../../components/TaskRow";
import { store, useCollection, useSettings } from "../../core/store";
import { isoDate } from "../../core/dates";
import { FoundChips, useComposer } from "../../components/TaskComposer";
import { outsideProjects } from "../../core/taskScope";
import type { Task } from "../../core/types";

/** "Monday-Dec-14-2026": the sticky note's date line. Pure, for tests. */
export function stickyDate(d: Date = new Date()): string {
  const day = d.toLocaleDateString("en-US", { weekday: "long" });
  const mon = d.toLocaleDateString("en-US", { month: "short" });
  return `${day}-${mon}-${d.getDate()}-${d.getFullYear()}`;
}

/** Today's top 3; yesterday's note does not carry over. Pure, for tests. */
export function todayTop3(top3: { date: string; items: string[]; done?: boolean[] } | undefined, today = isoDate()) {
  const fresh = top3?.date === today;
  return { items: [0, 1, 2].map((i) => (fresh ? top3!.items[i] ?? "" : "")), done: [0, 1, 2].map((i) => !!(fresh && top3!.done?.[i])) };
}

const TOP3_HINT = ["My most important thing", "My second most important thing", "My third most important thing"];

/** Sticky note over the Tasks list: today's date and the 3 most important things. Drop a task on a line to put it there. */
export function Top3Note() {
  const [settings, setSettings] = useSettings();
  const today = isoDate();
  const saved = todayTop3(settings.top3, today);
  const [items, setItems] = useState(saved.items);
  const [dropAt, setDropAt] = useState<number | null>(null);
  // A new day (or another copy of the note saving) resets what's shown.
  const key = `${settings.top3?.date}|${settings.top3?.items.join("\u0000")}`;
  useEffect(() => { setItems(todayTop3(settings.top3, today).items); }, [key, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (nextItems: string[], done = saved.done) => setSettings({ top3: { date: today, items: nextItems.map((s) => s.trim()), done } });
  return (
    <section className="top3-note" aria-label="Today's top 3">
      <h3 className="top3-date">{stickyDate()}</h3>
      <ol className="top3-list">
        {items.map((text, i) => (
          <li key={i} className={`${saved.done[i] ? "done" : ""}${dropAt === i ? " drop" : ""}`}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = e.dataTransfer.effectAllowed === "copy" ? "copy" : "move"; if (dropAt !== i) setDropAt(i); }}
            onDragLeave={() => setDropAt(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDropAt(null);
              const t = e.dataTransfer.getData("text/plain").trim();
              if (!t) return;
              const next = items.map((s, j) => (j === i ? t : s));
              setItems(next);
              save(next, saved.done.map((d, j) => (j === i ? false : d)));
            }}>
            <span className="top3-n">{i + 1})</span>
            <input value={text} placeholder={TOP3_HINT[i]} aria-label={`Most important thing ${i + 1}`}
              onChange={(e) => setItems(items.map((s, j) => (j === i ? e.target.value : s)))}
              onBlur={() => { if (text.trim() !== saved.items[i]) save(items); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
            {text.trim() && (
              <button className={`top3-check${saved.done[i] ? " on" : ""}`} aria-pressed={saved.done[i]} aria-label={saved.done[i] ? `Mark ${i + 1} not done` : `Mark ${i + 1} done`}
                onClick={() => save(items, saved.done.map((d, j) => (j === i ? !d : d)))}><Icon name="Check" size={11} strokeWidth={3} /></button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One line of the Mind dump: a checkbox item or a section heading. */
export type DumpLine = { kind: "item"; text: string; done: boolean; doneAt?: string; notes?: string } | { kind: "heading"; text: string; level: number };

const HEADING = /^\s*(#{1,6})\s+(.*)$/;
const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
const CHECK = /^\[( |x|X)\]\s*(.*)$/;
/** Ticked items carry when they were done: "- [x] call the lab (done 2026-12-14 15:42)". */
const DONE_AT = /\s*\(done (\d{4}-\d{2}-\d{2} \d{2}:\d{2})\)$/;

/**
 * Reads the note as a checklist. "# Heading" lines stay headings; every other non-empty line
 * ("- [x] done", "- item", "plain text") becomes a checkbox item. Indented plain lines right
 * under an item are that item's notes. Pure, for tests.
 */
export function parseDump(md: string): DumpLine[] {
  const out: DumpLine[] = [];
  for (const raw of md.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const last = out[out.length - 1];
    if (/^\s{2,}\S/.test(raw) && !BULLET.test(raw) && last?.kind === "item") {
      last.notes = last.notes ? `${last.notes}\n${raw.trim()}` : raw.trim();
      continue;
    }
    const h = HEADING.exec(raw);
    if (h) { if (h[2].trim()) out.push({ kind: "heading", text: h[2].trim(), level: h[1].length }); continue; }
    let text = raw.trim();
    const b = BULLET.exec(raw);
    if (b) text = b[1].trim();
    const c = CHECK.exec(text);
    const done = !!c && c[1].toLowerCase() === "x";
    if (c) text = c[2].trim();
    const at = done ? DONE_AT.exec(text) : null;
    if (at) text = text.slice(0, at.index).trim();
    if (text) out.push(at ? { kind: "item", text, done, doneAt: at[1] } : { kind: "item", text, done });
  }
  return out;
}

/** Writes the checklist back as Markdown task-list lines. Pure, for tests. */
export function serializeDump(lines: DumpLine[]): string {
  return lines.map((l) => (l.kind === "heading" ? `${"#".repeat(l.level)} ${l.text}`
    : `- [${l.done ? "x" : " "}] ${l.text}${l.done && l.doneAt ? ` (done ${l.doneAt})` : ""}`
      + (l.notes ? l.notes.split(/\r?\n/).filter((n) => n.trim()).map((n) => `\n  ${n.trim()}`).join("") : ""))).join("\n");
}

/** Moves line `from` to position `to` (drag and drop). Pure, for tests. */
export function moveDumpLine(lines: DumpLine[], from: number, to: number): DumpLine[] {
  if (from === to || from < 0 || to < 0 || from >= lines.length || to >= lines.length) return lines;
  const next = [...lines];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Where "Add a task" puts new items: on top, like Google Tasks (under the first heading if the note starts with one). */
export const dumpTop = (lines: DumpLine[]) => (lines[0]?.kind === "heading" ? 1 : 0);

/** Inserts a new open item at position `at`. Pure, for tests. */
export function insertDumpItem(lines: DumpLine[], at: number, text: string): DumpLine[] {
  return [...lines.slice(0, at), { kind: "item", text, done: false }, ...lines.slice(at)];
}

/** New items go on top, like Google Tasks (under the first heading if the note starts with one). */
export function addDumpItem(lines: DumpLine[], text: string): DumpLine[] {
  return insertDumpItem(lines, dumpTop(lines), text);
}

/** Stable id for a task moved over from the old note, so moving twice never makes duplicates. */
const dumpTaskId = (text: string) => {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)!) | 0;
  return `t-dump-${(h >>> 0).toString(36)}`;
};

/**
 * The old Tasks-list note becomes real tasks (no project), in the same order, keeping notes and
 * completion times. Headings are dropped. Pure, for tests.
 */
export function dumpToTasks(md: string, now = new Date().toISOString()): Task[] {
  return parseDump(md).flatMap((l) => (l.kind !== "item" ? [] : [{
    id: dumpTaskId(l.text), title: l.text, status: l.done ? "done" : "next", createdAt: now, source: "user",
    ...(l.notes ? { notes: l.notes } : {}),
    ...(l.done ? { completedAt: l.doneAt ? new Date(l.doneAt.replace(" ", "T")).toISOString() : now } : {}),
  } as Task]));
}

/** Moves the old note's items into My Tasks once; the old text is kept in settings.mindDumpBackup. */
export function migrateDump() {
  const md = store.get("settings").mindDump;
  if (!md?.trim()) return;
  store.set("settings", (st) => ({ ...st, mindDump: undefined, mindDumpBackup: md }));
  const moved = dumpToTasks(md);
  store.set("tasks", (ts) => {
    const have = new Set(ts.map((t) => t.id));
    return [...moved.filter((t) => !have.has(t.id)), ...ts];
  });
}

/**
 * Tasks panel (top-bar button, and beside the Projects and Tasks pages): today's sticky note on top, then
 * My Tasks — the same tasks as the Tasks page (everything outside projects). Add one at a time, tick,
 * drag to reorder, click a title to edit it and its details. With `onClose` it is the floating copy;
 * `noteOnly` (on the Tasks page, which already lists My Tasks) shows just the sticky note.
 */
export function MindDumpPanel({ onClose, noteOnly = false }: { onClose?: () => void; noteOnly?: boolean } = {}) {
  const [settings, setSettings] = useSettings();
  const floating = !!onClose;
  const collapsed = !floating && !!settings.mindDumpCollapsed;
  // Items typed into the old note move into My Tasks (also when a synced copy of the note arrives later).
  useEffect(() => { migrateDump(); }, [settings.mindDump]);

  if (collapsed) return <SideToggle label="Tasks" icon="ListChecks" onOpen={() => setSettings({ mindDumpCollapsed: undefined })} />;

  return (
    <aside className={`rlog-panel rlog-side rlog-dump${floating ? " dump-float" : ""}`} aria-label="Tasks list"
      onKeyDown={floating ? (e) => { if (e.key === "Escape" && !e.defaultPrevented) onClose?.(); } : undefined}>
      <header className="rlog-head">
        {floating
          ? <button className="icon-btn sm rlog-collapse" onClick={onClose} aria-label="Close Tasks list" title="Close (Esc)"><Icon name="X" size={14} /></button>
          : <SideCollapse label="Tasks list" onCollapse={() => setSettings({ mindDumpCollapsed: true })} />}
        <span className="rlog-title">Tasks</span>
        <div className="rlog-sub"><Link to="/tasks" onClick={onClose}>Open My Tasks</Link></div>
      </header>
      {/* The sticky note sits on top; drag a task onto one of its lines. */}
      <Top3Note />
      {!noteOnly && <MyTasksList autoFocus={floating} />}
    </aside>
  );
}

/** My Tasks inside the panel: "Add a task" on top, open tasks (drag to reorder), completed folded underneath. */
function MyTasksList({ autoFocus }: { autoFocus?: boolean }) {
  const [tasks] = useCollection("tasks");
  const [projects] = useCollection("projects");
  const c = useComposer();
  const [showDone, setShowDone] = useState(false);
  const mine = outsideProjects(tasks, projects);
  const open = mine.filter((t) => t.status === "next");
  const done = mine.filter((t) => t.status === "done").sort((x, y) => (y.completedAt ?? "").localeCompare(x.completedAt ?? ""));
  const add = () => {
    const t = c.task();
    if (!t) return;
    store.set("tasks", (ts) => [t, ...ts]);
    c.reset();
  };
  return (
    <div className="dump-list">
      <form className="dump-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Icon name="Plus" size={15} />
        <input autoFocus={autoFocus} value={c.text} placeholder="Add a task" aria-label="Add to Tasks list"
          onChange={(e) => c.setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && c.text) { e.preventDefault(); e.stopPropagation(); c.reset(); } }} />
      </form>
      <FoundChips found={c.found} onTakeBack={c.takeBack} />
      {open.length
        ? <ReorderableTaskList tasks={open} compact />
        : <p className="dump-empty">Nothing here. Type above and press Enter.</p>}
      {done.length > 0 && (
        <div className="dump-done">
          <button className="gtasks-done-toggle" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
            <Icon name={showDone ? "ChevronDown" : "ChevronRight"} size={14} />Completed ({done.length})
          </button>
          {showDone && <ul className="list">{done.slice(0, 50).map((t) => <TaskRow key={t.id} task={t} compact />)}</ul>}
        </div>
      )}
    </div>
  );
}

/** Chevron in a side column's header that folds it to a thin strip. */
export function SideCollapse({ label, onCollapse }: { label: string; onCollapse: () => void }) {
  return (
    <button className="icon-btn sm rlog-collapse" onClick={onCollapse} aria-label={`Collapse ${label}`} title="Collapse">
      <Icon name="ChevronRight" size={14} />
    </button>
  );
}

/** A folded side column: a thin strip you click to open again. */
export function SideToggle({ label, icon, count, onOpen }: { label: string; icon: string; count?: number; onOpen: () => void }) {
  return (
    <button className="rlog-panel rlog-side-folded" onClick={onOpen} aria-label={`Expand ${label}`} title={`Show ${label}`}>
      <Icon name="ChevronLeft" size={14} />
      <Icon name={icon} size={14} />
      <span className="rlog-side-folded-label">{label}{count ? ` · ${count}` : ""}</span>
    </button>
  );
}
