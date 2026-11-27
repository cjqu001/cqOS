// Morning briefing. Phase 1 builds it deterministically from local data (no AI
// needed). Phase 6 can pass the same facts to a local LLM (Ollama) for prose.
import { daysUntil, isoDate, timeLabel } from "./dates";
import type { CalendarEvent, Email, Habit, Project, Task } from "./types";

export interface BriefingFacts {
  lines: { icon: string; text: string; tone?: "red" | "amber" | "green" }[];
  spoken: string;
}

export function buildBriefing(d: { tasks: Task[]; events: CalendarEvent[]; emails: Email[]; projects: Project[]; habits: Habit[] }): BriefingFacts {
  const today = new Date().toDateString();
  const todays = d.events.filter((e) => new Date(e.start).toDateString() === today).sort((a, b) => a.start.localeCompare(b.start));
  const next = todays.find((e) => new Date(e.end).getTime() > Date.now());
  const dueSoon = d.tasks.filter((t) => t.due && !["done", "trash"].includes(t.status) && daysUntil(t.due) <= 1);
  const overdueWaiting = d.tasks.filter((t) => t.status === "waiting" && t.due && daysUntil(t.due) < 0);
  const highMail = d.emails.filter((e) => e.unread && e.priority === "high");
  const atRisk = d.projects.filter((p) => p.status === "active" && p.deadline && daysUntil(p.deadline) <= 14);
  const noNext = d.projects.filter((p) => p.status === "active" && !d.tasks.some((t) => t.projectId === p.id && t.status === "next"));
  const inbox = d.tasks.filter((t) => t.status === "inbox").length;
  const habitsLeft = d.habits.filter((h) => !h.log[isoDate()]).length;

  const lines: BriefingFacts["lines"] = [];
  lines.push({ icon: "CalendarDays", text: `${todays.length} events today${next ? ` — next: ${next.title} at ${timeLabel(next.start)}` : ""}.` });
  if (dueSoon.length) lines.push({ icon: "Flag", tone: "red", text: `${dueSoon.length} hard deadline${dueSoon.length > 1 ? "s" : ""} today/tomorrow: ${dueSoon.map((t) => t.title).slice(0, 2).join("; ")}.` });
  if (highMail.length) lines.push({ icon: "Mail", tone: "amber", text: `${highMail.length} high-priority unread emails (${highMail.map((e) => e.from).join(", ")}).` });
  if (atRisk.length) lines.push({ icon: "AlertTriangle", tone: "amber", text: `Deadlines within 2 weeks: ${atRisk.map((p) => `${p.name} (${daysUntil(p.deadline!)}d)`).join(", ")}.` });
  if (overdueWaiting.length) lines.push({ icon: "Hourglass", tone: "red", text: `Follow up: ${overdueWaiting.map((t) => `${t.waitingOn} — ${t.title}`).join("; ")}.` });
  if (noNext.length) lines.push({ icon: "Compass", text: `${noNext.length} active project${noNext.length > 1 ? "s have" : " has"} no next action: ${noNext.map((p) => p.name).join(", ")}.` });
  lines.push({ icon: "Inbox", text: `${inbox} items in your GTD inbox · ${habitsLeft} habits left today.`, tone: inbox > 5 ? "amber" : undefined });

  const spoken = lines.map((l) => l.text).join(" ");
  return { lines, spoken };
}
