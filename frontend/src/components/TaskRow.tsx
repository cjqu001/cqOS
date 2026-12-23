import { useLayoutEffect, useRef, useState, type LiHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { TaskEditor } from "./TaskEditor";
import { Icon } from "./Icon";
import { DueBadge } from "./ui";
import { doneLabel, isoDate } from "../core/dates";
import { taskDay } from "../core/calendar";
import { useOS } from "../core/os";
import { planLabel } from "../core/quickAdd";
import { repeatLabel } from "../core/repeat";
import { usePhone } from "../core/usePhone";
import { store, useCollection } from "../core/store";
import type { Task } from "../core/types";

export function toggleTask(id: string) {
  store.set("tasks", (ts) => ts.map((t) => t.id === id
    ? (t.status === "done"
      ? { ...t, status: "next", completedAt: undefined }
      : { ...t, status: "done", completedAt: new Date().toISOString() })
    : t));
}

export function updateTask(id: string, patch: Partial<Task>) {
  store.set("tasks", (ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
}

/** When a task is planned ("Today 3:00 PM · 30m") and whether it repeats, under its title. */
export function PlanLine({ task }: { task: Task }) {
  const day = taskDay(task);
  if (!day) return null;
  const late = day < isoDate() && task.status !== "done";
  return (
    <span className={`plan-line${late ? " late" : ""}`}>
      <Icon name="CalendarDays" size={11} />{planLabel({ ...task, doOn: day })}
      {task.repeat && <span className="plan-repeat" title={repeatLabel(task.repeat)}><Icon name="RefreshCw" size={10} /><span className="sr-only">{repeatLabel(task.repeat)}</span></span>}
    </span>
  );
}

const KIND_ICON: Record<string, string> = {
  thought: "Lightbulb", task: "CheckCircle2", email: "Mail", note: "NotebookPen", document: "FileText", link: "Link2",
  voice: "Mic", photo: "Camera", idea: "Sparkles",
};
export const kindIcon = (k?: string) => KIND_ICON[k ?? "thought"] ?? "Circle";

/**
 * Inline task notes (Google Tasks "Details"): a textarea that grows with its text,
 * saved when it loses focus or on Escape. Empty text clears the notes.
 */
export function TaskNotes({ task, onClose, className = "task-notes" }: { task: Task; onClose?: () => void; className?: string }) {
  const [text, setText] = useState(task.notes ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const save = () => {
    const next = text.trim() ? text : undefined;
    if (next !== (task.notes || undefined)) updateTask(task.id, { notes: next });
  };
  return (
    <textarea ref={ref} className={className} rows={1} autoFocus value={text} placeholder="Details"
      aria-label={`Notes for “${task.title}”`}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); save(); onClose?.(); } }} />
  );
}

/**
 * A task opened in place (Google Tasks style): the title becomes editable and Details sits under it.
 * Details takes the focus; Shift+Tab goes back to the title, Tab comes down again. Clicking anywhere
 * outside, or Esc, saves and closes both.
 */
export function TaskInlineEdit({ task, onClose, titleClass = "task-title-input", children }: {
  task: Task; onClose: () => void; titleClass?: string; children?: ReactNode;
}) {
  const [title, setTitle] = useState(task.title);
  const saveTitle = () => { const t = title.trim(); if (t && t !== task.title) updateTask(task.id, { title: t }); };
  return (
    <div className="task-inline" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onClose(); }}>
      <input className={titleClass} value={title} aria-label={`Title of “${task.title}”`}
        onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); saveTitle(); (e.currentTarget.parentElement?.querySelector("textarea") as HTMLElement | null)?.focus(); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTitle(task.title); onClose(); }
        }} />
      {children}
      <TaskNotes task={task} onClose={onClose} />
    </div>
  );
}

export function TaskRow({ task, showProject = true, compact = false, rowProps, grip = false }: {
  task: Task; showProject?: boolean; compact?: boolean;
  /** Extra props for the row element (drag-and-drop handlers, classes). */
  rowProps?: LiHTMLAttributes<HTMLLIElement>;
  /** Show a drag handle at the left edge. */
  grip?: boolean;
}) {
  const [projects] = useCollection("projects");
  const p = task.projectId ? projects.find((x) => x.id === task.projectId) : undefined;
  const done = task.status === "done";
  const [editing, setEditing] = useState(false);
  // Click the title to open the row's notes in place, like Google Tasks.
  const [open, setOpen] = useState(false);
  const os = useOS();
  const phone = usePhone();
  // On a phone a tap opens the full editor, and a tick (easy to hit by accident) can be undone.
  const edit = () => (phone ? setEditing(true) : setOpen(true));
  const tick = () => {
    toggleTask(task.id);
    if (phone && !done) os.toast(`Done: ${task.title.length > 40 ? `${task.title.slice(0, 40)}…` : task.title}`, { label: "Undo", run: () => { if (store.get("tasks").find((t) => t.id === task.id)?.status === "done") toggleTask(task.id); } });
  };
  return (
    <li {...rowProps} draggable={open || phone ? false : rowProps?.draggable}
      className={`list-row task-row${compact ? " compact" : ""}${open ? " open" : ""} ${rowProps?.className ?? ""}`}>
      {grip && !phone && <span className="task-grip" aria-hidden="true"><Icon name="GripVertical" size={14} /></span>}
      <button className={`tick ${done ? "done" : ""}`} onClick={tick} aria-label={done ? `Mark “${task.title}” not done` : `Complete “${task.title}”`} aria-pressed={done}>
        <Icon name="Check" size={11} strokeWidth={3} />
      </button>
      <div className="grow">
        {open
          ? <TaskInlineEdit task={task} onClose={() => setOpen(false)} />
          : (
            <div className="task-title-line">
              <button type="button" className="task-title truncate" onClick={edit} aria-expanded={false}
                title="Edit title and details (Tab)"
                onKeyDown={(e) => { if (e.key === "Tab" && !e.shiftKey && !e.altKey && !e.ctrlKey && !phone) { e.preventDefault(); setOpen(true); } }}
                style={{ textDecoration: done ? "line-through" : undefined, color: done ? "var(--text-3)" : undefined }}>
                {task.decision && <span className="badge violet" style={{ marginRight: 6 }}>Decision</span>}
                {task.title}
              </button>
              {task.notes && <button type="button" className="task-more" tabIndex={-1} onClick={edit} title="Has details" aria-label={`Show details of “${task.title}”`}>…</button>}
            </div>
          )}
        {!done && <PlanLine task={task} />}
        {!compact && (showProject && p || task.waitingOn) && (
          <div className="tiny muted truncate">
            {task.waitingOn && <>Waiting on {task.waitingOn}{p ? " · " : ""}</>}
            {showProject && p && <Link to={`/projects/${p.id}`} style={{ color: "inherit" }}><i className="dot" style={{ background: p.color, width: 6, height: 6, marginRight: 4 }} />{p.name}</Link>}
          </div>
        )}
        {done && task.completedAt && <time className="done-at" dateTime={task.completedAt}>{doneLabel(task.completedAt)}</time>}
      </div>
      <div className="meta">
        {task.context && !compact && <span className="tiny">{task.context}</span>}
        {task.minutes && <span className="tiny num">{task.minutes}m</span>}
        <DueBadge due={task.due} />
        <button type="button" className="icon-btn sm task-edit" onClick={() => setEditing(true)} aria-label={`Edit “${task.title}”`}><Icon name="Pencil" size={13} /></button>
      </div>
      {editing && <TaskEditor task={task} onClose={() => setEditing(false)} />}
    </li>
  );
}
