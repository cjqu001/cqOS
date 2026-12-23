import { useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { taskFromText, parseQuickAdd, type Found } from "../core/quickAdd";
import { store } from "../core/store";
import type { Task } from "../core/types";

const FOUND_ICON: Record<Found["kind"], string> = {
  date: "CalendarDays", time: "Clock", length: "Hourglass", repeat: "RefreshCw", deadline: "Flag", context: "Tag", project: "FolderKanban", star: "Star",
};

/** Text being typed, with what was understood from it and what the person took back. */
export function useComposer() {
  const [text, setText] = useState("");
  const [ignore, setIgnore] = useState<string[]>([]);
  const first = text.split(/\r?\n/)[0];
  const found = useMemo(() => (first.trim() ? parseQuickAdd(first, { projects: store.get("projects"), ignore }).found : []), [first, ignore]);
  const reset = () => { setText(""); setIgnore([]); };
  return {
    text, setText, found, reset,
    takeBack: (f: Found) => setIgnore((x) => [...x, f.text]),
    task: (extra?: Partial<Task>) => taskFromText(text, { projects: store.get("projects"), ignore, extra }),
  };
}

/** What was recognised in the text, as chips; tap one to keep those words in the title instead. */
export function FoundChips({ found, onTakeBack }: { found: Found[]; onTakeBack: (f: Found) => void }) {
  if (!found.length) return null;
  return (
    <div className="found-chips" aria-label="Recognised" role="group">
      {found.map((f, i) => (f.text
        ? <button key={i} type="button" className={`found-chip ${f.kind}`} onMouseDown={(e) => e.preventDefault()} onClick={() => onTakeBack(f)}
            aria-label={`${f.label}: keep “${f.text}” as text instead`} title={`Keep “${f.text}” as text`}><Icon name={FOUND_ICON[f.kind]} size={12} />{f.label}<Icon name="X" size={11} /></button>
        : <span key={i} className={`found-chip ${f.kind}`}><Icon name={FOUND_ICON[f.kind]} size={12} />{f.label}</span>))}
    </div>
  );
}

/**
 * "Add a task" box that understands dates, times, repeats, @contexts, #projects and "!".
 * Tab goes from the title to Details; Enter in the title (Ctrl+Enter in Details) adds and starts the next one.
 */
export function TaskComposer({ label, extra, onAdd, onClose }: { label: string; extra?: Partial<Task>; onAdd: (t: Task) => void; onClose: () => void }) {
  const c = useComposer();
  const input = useRef<HTMLInputElement>(null);
  const [details, setDetails] = useState("");
  // Details typed without a title still make a task: its first line becomes the title.
  const made = () => {
    const t = c.task(extra);
    if (!t) return taskFromText(details, { projects: store.get("projects"), extra });
    return details.trim() ? { ...t, notes: details.trim() } : t;
  };
  const add = () => {
    const t = made();
    if (!t) { onClose(); return; }
    onAdd(t);
    c.reset();
    setDetails("");
    input.current?.focus();
  };
  return (
    <div className="gtasks-adding"
      onKeyDown={(e) => { if (e.key === "Escape") { c.reset(); setDetails(""); onClose(); } }}
      onBlur={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node | null)) return; const t = made(); if (t) onAdd(t); onClose(); }}>
      <div className="gtasks-add-row">
        <span className="gtasks-circle" aria-hidden />
        <input ref={input} className="gtasks-add-input" autoFocus value={c.text} placeholder="Call the lab tomorrow 3pm" aria-label={label} enterKeyHint="done"
          onChange={(e) => c.setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
      </div>
      <textarea className="gtasks-add-details" rows={1} value={details} placeholder="Details" aria-label="Details of the new task"
        onChange={(e) => setDetails(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }} />
      <FoundChips found={c.found} onTakeBack={c.takeBack} />
    </div>
  );
}
