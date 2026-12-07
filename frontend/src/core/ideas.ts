// Ideas: quick notes captured from anywhere, modelled on the Habit Tracker's
// sticky dev note (text + the page it came from + when). They live in their
// own `ideas` collection, apart from the GTD inbox, until you turn one into a task.
import type { Idea, Task } from "./types";
import type { RouteDef } from "./commands";

const uid = () => `idea-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** The page a path belongs to: the longest route that matches ("/projects/p1" → Projects). */
export function pageTitle(path: string, routes: RouteDef[]): string {
  const hit = routes
    .filter((r) => path === r.path || (r.path !== "/" && path.startsWith(r.path + "/")))
    .sort((a, b) => b.path.length - a.path.length)[0];
  return hit?.title ?? path;
}

export function newIdea(text: string, page: string, title: string, now = new Date().toISOString()): Idea {
  return { id: uid(), text, createdAt: now, page, pageTitle: title };
}

/** Save new text into an idea (blank text keeps the idea; the panel deletes empty ones on close). */
export function editIdea(ideas: Idea[], id: string, text: string, now = new Date().toISOString()): Idea[] {
  return ideas.map((i) => (i.id === id && i.text !== text ? { ...i, text, updatedAt: now } : i));
}

/** Drop ideas that were opened but never written in. */
export function pruneEmpty(ideas: Idea[]): Idea[] {
  return ideas.some((i) => !i.text.trim()) ? ideas.filter((i) => i.text.trim()) : ideas;
}

/** First line is the task title; the rest, plus where the idea came from, goes in the notes. */
export function ideaToTask(idea: Idea, now = new Date().toISOString()): Task {
  const [first, ...rest] = idea.text.trim().split("\n");
  const title = first.trim().slice(0, 200) || "Idea";
  const origin = `From an idea on ${idea.pageTitle ?? idea.page}, ${idea.createdAt.slice(0, 10)}.`;
  const notes = [rest.join("\n").trim(), origin].filter(Boolean).join("\n\n");
  return { id: `t-${idea.id}`, title, notes, status: "inbox", kind: "idea", createdAt: now, source: "user" };
}

export function filterIdeas(ideas: Idea[], q: string): Idea[] {
  const needle = q.trim().toLowerCase();
  const sorted = [...ideas].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!needle) return sorted;
  return sorted.filter((i) => i.text.toLowerCase().includes(needle) || (i.pageTitle ?? i.page).toLowerCase().includes(needle));
}
