import { useState } from "react";
import { Icon } from "./Icon";
import { ContextChips } from "./ContextChips";
import { store, useCollection } from "../core/store";
import type { Energy, Task, TaskStatus } from "../core/types";

/** The editable fields of a task, as strings so form inputs can hold them. */
export interface TaskDraft {
  title: string;
  notes: string;
  status: TaskStatus;
  projectId: string;
  context: string;
  energy: "" | Energy;
  minutes: string;
  due: string;
  deferUntil: string;
  priority: "" | "1" | "2" | "3";
  important: boolean;
  waitingOn: string;
}


export function taskDraft(t: Task): TaskDraft {
  return {
    title: t.title, notes: t.notes ?? "", status: t.status, projectId: t.projectId ?? "", context: t.context ?? "",
    energy: t.energy ?? "", minutes: t.minutes ? String(t.minutes) : "", due: t.due ?? "", deferUntil: t.deferUntil ?? "",
    priority: t.priority ? (String(t.priority) as TaskDraft["priority"]) : "", important: !!t.important, waitingOn: t.waitingOn ?? "",
  };
}

/** Apply an edited draft to a task. Blank fields are cleared; completing stamps completedAt, reopening clears it. */
export function applyTaskEdit(t: Task, d: TaskDraft, now: string): Task {
  const opt = (s: string) => (s.trim() ? s.trim() : undefined);
  const minutes = Number.parseInt(d.minutes, 10);
  const next: Task = {
    ...t,
    title: d.title.trim() || t.title,
    notes: opt(d.notes),
    status: d.status,
    projectId: opt(d.projectId),
    context: opt(d.context),
    energy: d.energy || undefined,
    minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : undefined,
    due: opt(d.due),
    deferUntil: opt(d.deferUntil),
    priority: d.priority ? (Number(d.priority) as 1 | 2 | 3) : undefined,
    important: d.important || undefined,
    waitingOn: opt(d.waitingOn),
  };
  if (d.status === "done" && t.status !== "done") next.completedAt = now;
  if (d.status !== "done") next.completedAt = undefined;
  return next;
}

export function TaskEditor({ task, onClose }: { task: Task; onClose: () => void }) {
  const [projects] = useCollection("projects");
  const [d, setD] = useState<TaskDraft>(() => taskDraft(task));
  const set = <K extends keyof TaskDraft>(k: K, v: TaskDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const save = () => {
    if (!d.title.trim()) return;
    const now = new Date().toISOString();
    store.set("tasks", (ts) => ts.map((t) => (t.id === task.id ? applyTaskEdit(t, d, now) : t)));
    onClose();
  };
  const trash = () => {
    store.set("tasks", (ts) => ts.map((t) => (t.id === task.id ? { ...t, status: "trash" } : t)));
    onClose();
  };
  const pickable = projects.filter((p) => p.status !== "archived" || p.id === task.projectId);

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Edit task" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <div className="dialog-head">
          <Icon name="CheckCircle2" size={16} className="muted" />
          <h2 className="grow">Edit task</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="X" size={16} /></button>
        </div>
        <form className="dialog-body task-editor" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="field span-2"><span>Task</span>
            <input className="input" autoFocus required maxLength={300} value={d.title} onChange={(e) => set("title", e.target.value)} />
          </label>
          <label className="field span-2"><span>Notes</span>
            <textarea className="textarea" rows={3} value={d.notes} onChange={(e) => set("notes", e.target.value)} />
          </label>
          <label className="field"><span>Project</span>
            <select className="input" value={d.projectId} onChange={(e) => set("projectId", e.target.value)}>
              <option value="">No project</option>
              {pickable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <div className="field span-2"><span>Context <span className="muted" style={{ fontWeight: 400 }}>(where or with what you can do it)</span></span>
            <ContextChips label="" value={d.context} onChange={(v) => set("context", v)} />
          </div>
          <label className="field"><span>Hard deadline</span>
            <input className="input" type="date" value={d.due} onChange={(e) => set("due", e.target.value)} />
          </label>
          <label className="field"><span>Don’t show until</span>
            <input className="input" type="date" value={d.deferUntil} onChange={(e) => set("deferUntil", e.target.value)} />
          </label>
          <label className="field"><span>Minutes</span>
            <input className="input" type="number" min={1} step={5} value={d.minutes} onChange={(e) => set("minutes", e.target.value)} />
          </label>
          {d.status === "waiting" && (
            <label className="field span-2"><span>Waiting on</span>
              <input className="input" placeholder="Who or what" value={d.waitingOn} onChange={(e) => set("waitingOn", e.target.value)} />
            </label>
          )}
          <label className="row small span-2" style={{ gap: 6 }}>
            <input type="checkbox" checked={d.important} onChange={(e) => set("important", e.target.checked)} style={{ accentColor: "var(--accent)" }} />
            Important (shows on the dashboard’s Important list)
          </label>
          <button type="submit" hidden />
        </form>
        <div className="dialog-foot">
          <button className="btn btn-ghost btn-danger" onClick={trash} title="Move to Trash (recoverable)"><Icon name="Trash2" size={14} />Move to trash</button>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={!d.title.trim()}>Save task</button>
        </div>
      </div>
    </div>
  );
}
