import type { Project, Task } from "../../core/types";

/** Progress = share of completed milestones and project tasks (equal weight). */
export function projectProgress(p: Project, tasks: Task[]): number {
  if (p.status === "completed") return 1;
  const ms = p.milestones.length ? p.milestones.filter((m) => m.done).length / p.milestones.length : 0;
  const pt = tasks.filter((t) => t.projectId === p.id && t.status !== "trash" && t.status !== "reference");
  const ts = pt.length ? pt.filter((t) => t.status === "done").length / pt.length : ms;
  return Math.round(((ms + ts) / 2) * 100) / 100;
}

export function needsAttention(p: Project, tasks: Task[]): string[] {
  const reasons: string[] = [];
  if (p.status !== "active") return reasons;
  if (!tasks.some((t) => t.projectId === p.id && t.status === "next")) reasons.push("No next action");
  const overdue = p.milestones.filter((m) => !m.done && new Date(m.date) < new Date(new Date().toDateString()));
  if (overdue.length) reasons.push(`${overdue.length} overdue milestone${overdue.length > 1 ? "s" : ""}`);
  if (tasks.some((t) => t.projectId === p.id && t.status === "waiting" && t.due && new Date(t.due) < new Date())) reasons.push("Overdue waiting-for");
  return reasons;
}

export const PROJECT_CATEGORIES = ["Personal", "Professional", "Academic", "Research", "Software development", "Financial", "Household", "Publishing"];
