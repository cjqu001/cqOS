import { Link } from "react-router-dom";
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

export function TaskRow({ task, showProject = true, compact = false }: { task: Task; showProject?: boolean; compact?: boolean }) {
  const [projects] = useCollection("projects");
  const p = task.projectId ? projects.find((x) => x.id === task.projectId) : undefined;
  const done = task.status === "done";
  return (
    <li className="list-row" style={{ minHeight: compact ? 30 : 34 }}>
      <button className={`tick ${done ? "done" : ""}`} onClick={() => toggleTask(task.id)} aria-label={done ? `Mark “${task.title}” not done` : `Complete “${task.title}”`} aria-pressed={done}>
        <Icon name="Check" size={11} strokeWidth={3} />
      </button>
      <div className="grow">
        <div className="truncate" style={{ textDecoration: done ? "line-through" : undefined, color: done ? "var(--text-3)" : undefined }}>
          {task.decision && <span className="badge violet" style={{ marginRight: 6 }}>Decision</span>}
          {task.title}
        </div>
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
      </div>
    </li>
  );
}
