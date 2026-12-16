import type { Task } from "./types";

/** The Tasks page lists work outside projects; project tasks live on their project.
 *  A task whose project is gone counts as outside, so it never disappears. Pure, testable. */
export function outsideProjects(tasks: Task[], projects: { id: string }[]): Task[] {
  const ids = new Set(projects.map((p) => p.id));
  return tasks.filter((t) => !t.projectId || !ids.has(t.projectId));
}
