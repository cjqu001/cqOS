import { useState, type LiHTMLAttributes } from "react";
import { Link } from "react-router-dom";
import { TaskEditor } from "./TaskEditor";
import { Icon } from "./Icon";
import { DueBadge } from "./ui";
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

const KIND_ICON: Record<string, string> = {
  thought: "Lightbulb", task: "CheckCircle2", email: "Mail", note: "NotebookPen", document: "FileText", link: "Link2",
  voice: "Mic", photo: "Camera", idea: "Sparkles",
};
export const kindIcon = (k?: string) => KIND_ICON[k ?? "thought"] ?? "Circle";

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
  return (
    <li {...rowProps} className={`list-row task-row ${rowProps?.className ?? ""}`} style={{ minHeight: compact ? 30 : 34 }}>
      {grip && <span className="task-grip" aria-hidden="true"><Icon name="GripVertical" size={14} /></span>}
      <button className={`tick ${done ? "done" : ""}`} onClick={() => toggleTask(task.id)} aria-label={done ? `Mark “${task.title}” not done` : `Complete “${task.title}”`} aria-pressed={done}>
        <Icon name="Check" size={11} strokeWidth={3} />
      </button>
      <div className="grow">
        <button type="button" className="task-title truncate" onClick={() => setEditing(true)} title="Edit task"
          style={{ textDecoration: done ? "line-through" : undefined, color: done ? "var(--text-3)" : undefined }}>
          {task.decision && <span className="badge violet" style={{ marginRight: 6 }}>Decision</span>}
          {task.title}
        </button>
        {!compact && (showProject && p || task.waitingOn) && (
          <div className="tiny muted truncate">
            {task.waitingOn && <>Waiting on {task.waitingOn}{p ? " · " : ""}</>}
            {showProject && p && <Link to={`/projects/${p.id}`} style={{ color: "inherit" }}><i className="dot" style={{ background: p.color, width: 6, height: 6, marginRight: 4 }} />{p.name}</Link>}
          </div>
        )}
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
