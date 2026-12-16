import type { Project, ProjectGroup, ProjectSort, Task } from "../../core/types";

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

/** Tasks that belong to a project's checklist (everything except trash and reference). */
export function projectTasks(projectId: string, tasks: Task[]): Task[] {
  return tasks.filter((t) => t.projectId === projectId && t.status !== "trash" && t.status !== "reference");
}

export function taskCounts(projectId: string, tasks: Task[]): { done: number; total: number } {
  const list = projectTasks(projectId, tasks);
  return { done: list.filter((t) => t.status === "done").length, total: list.length };
}

/** Case-insensitive match on name, description, outcome, notes, category and task titles. */
export function matchesProjectSearch(p: Project, tasks: Task[], query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [p.name, p.description, p.outcome, p.notes, p.category, ...projectTasks(p.id, tasks).map((t) => t.title)].join(" ").toLowerCase();
  return hay.includes(q);
}

export interface ChecklistItem { id?: string; title: string; done: boolean; removed?: boolean }
export interface QuickEditDraft { name: string; description: string; items: ChecklistItem[] }

/**
 * Apply a quick-edit draft to the store collections. Existing tasks keep their GTD fields;
 * ticking marks them done, unticking a done task returns it to Next; removed tasks go to Trash
 * (recoverable) rather than being hard-deleted. New items become Next actions on the project.
 */
export function applyQuickEdit(
  project: Project, tasks: Task[], draft: QuickEditDraft,
  now = new Date().toISOString(), makeId: () => string = () => `t_${Math.random().toString(36).slice(2, 10)}`,
): { project: Project; tasks: Task[] } {
  const byId = new Map(draft.items.filter((i) => i.id).map((i) => [i.id!, i]));
  const updated = tasks.map((t): Task => {
    const item = t.projectId === project.id ? byId.get(t.id) : undefined;
    if (!item) return t;
    if (item.removed) return { ...t, status: "trash" };
    const title = item.title.trim() || t.title;
    if (item.done && t.status !== "done") return { ...t, title, status: "done", completedAt: now };
    if (!item.done && t.status === "done") return { ...t, title, status: "next", completedAt: undefined };
    return title === t.title ? t : { ...t, title };
  });
  const created = draft.items
    .filter((i) => !i.id && !i.removed && i.title.trim())
    .map((i): Task => ({
      id: makeId(), title: i.title.trim(), status: i.done ? "done" : "next", projectId: project.id,
      createdAt: now, source: "user", ...(i.done ? { completedAt: now } : {}),
    }));
  return { project: { ...project, name: draft.name.trim() || project.name, description: draft.description }, tasks: [...created, ...updated] };
}

/* ---------- creation, archive, delete ---------- */

const todayIso = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** A new project with sensible defaults; `fields` override them. */
export function newProject(fields: Partial<Project> & Pick<Project, "id">, now = new Date().toISOString()): Project {
  return {
    name: "New project", description: "", outcome: "", category: "Personal", status: "active", priority: 2,
    start: todayIso(), deadline: plusDays(30), color: "#0f766e", milestones: [], collaborators: [], emailIds: [], fileIds: [],
    notes: "", activity: [{ at: now, who: "You", text: "Created project" }], summary: "", shared: false,
    ...fields,
  };
}

export function archiveProject(p: Project, now = new Date().toISOString()): Project {
  if (p.status === "archived") return p;
  return { ...p, status: "archived", statusBeforeArchive: p.status, activity: [{ at: now, who: "You", text: "Archived project" }, ...p.activity] };
}

export function unarchiveProject(p: Project, now = new Date().toISOString()): Project {
  if (p.status !== "archived") return p;
  const { statusBeforeArchive, ...rest } = p;
  return { ...rest, status: statusBeforeArchive ?? "active", activity: [{ at: now, who: "You", text: "Restored from archive" }, ...p.activity] };
}

/** Remove a project; its tasks go to Trash (recoverable from Tasks) instead of being destroyed. */
export function deleteProject(projects: Project[], tasks: Task[], id: string): { projects: Project[]; tasks: Task[] } {
  return {
    projects: projects.filter((p) => p.id !== id),
    tasks: tasks.map((t): Task => (t.projectId === id && t.status !== "trash" ? { ...t, status: "trash" } : t)),
  };
}

/** Remove several projects at once (multi-select); their tasks go to Trash. */
export function deleteProjects(projects: Project[], tasks: Task[], ids: Iterable<string>): { projects: Project[]; tasks: Task[] } {
  const gone = new Set(ids);
  return {
    projects: projects.filter((p) => !gone.has(p.id)),
    tasks: tasks.map((t): Task => (t.projectId && gone.has(t.projectId) && t.status !== "trash" ? { ...t, status: "trash" } : t)),
  };
}

/** Click on the bare card (not a button, link or field) toggles selection in select mode. */
export function isBareClick(target: EventTarget | null): boolean {
  return !(target instanceof Element && target.closest("button, a, input, label, select, textarea"));
}

/* ---------- ordering ---------- */

export const PROJECT_SORTS: { id: ProjectSort; label: string }[] = [
  { id: "custom", label: "My order" }, { id: "priority", label: "Priority" }, { id: "deadline", label: "Deadline" },
  { id: "name", label: "Name" }, { id: "progress", label: "Progress" },
];

/** Projects in "My order": explicit `order` first, then the rest in stored order. */
function customOrder(projects: Project[]): Project[] {
  return projects.map((p, i) => ({ p, k: p.order ?? projects.length + i })).sort((a, b) => a.k - b.k).map((x) => x.p);
}

export function sortProjects(projects: Project[], tasks: Task[], sort: ProjectSort): Project[] {
  const base = customOrder(projects); // stable tie-breaker for every mode
  const idx = new Map(base.map((p, i) => [p.id, i]));
  const tie = (a: Project, b: Project) => idx.get(a.id)! - idx.get(b.id)!;
  const cmp: Record<ProjectSort, (a: Project, b: Project) => number> = {
    custom: tie,
    priority: (a, b) => a.priority - b.priority || tie(a, b),
    deadline: (a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || tie(a, b),
    name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || tie(a, b),
    progress: (a, b) => projectProgress(b, tasks) - projectProgress(a, tasks) || tie(a, b),
  };
  return [...base].sort(cmp[sort]);
}

/** Move `id` to where `targetId` is in "My order" and renumber every project. */
export function moveProject(projects: Project[], id: string, targetId: string): Project[] {
  const sorted = customOrder(projects);
  const from = sorted.findIndex((p) => p.id === id);
  const to = sorted.findIndex((p) => p.id === targetId);
  if (from < 0 || to < 0 || from === to) return projects;
  const [item] = sorted.splice(from, 1);
  sorted.splice(to, 0, item);
  const pos = new Map(sorted.map((p, i) => [p.id, i]));
  return projects.map((p) => ({ ...p, order: pos.get(p.id)! }));
}

/** Move one step earlier (-1) or later (+1) among `visible` (the projects currently shown). */
export function nudgeProject(projects: Project[], visible: Project[], id: string, dir: -1 | 1): Project[] {
  const list = customOrder(visible);
  const i = list.findIndex((p) => p.id === id);
  const target = list[i + dir];
  return i < 0 || !target ? projects : moveProject(projects, id, target.id);
}

/* ---------- import / export ---------- */

/** Exported projects carry their group by name (ids are local), so groups survive a round trip. */
export type ExportedProject = Project & { tasks: Task[]; group?: string };

export function exportProjects(projects: Project[], tasks: Task[], groups: ProjectGroup[] = []): ExportedProject[] {
  return projects.map((p) => {
    const { groupId, ...rest } = p;
    const group = groups.find((g) => g.id === groupId)?.name;
    return { ...rest, ...(group ? { group } : {}), tasks: tasks.filter((t) => t.projectId === p.id && t.status !== "trash") };
  });
}

export interface ImportResult {
  format: "CQ OS" | "Project Manager";
  projects: Project[];
  tasks: Task[];
  /** Group name per imported project id (from the export's `group` field). */
  groupNames?: Record<string, string>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";

/**
 * Parse a projects backup. Accepts this page's own export and the standalone
 * CQ OS Project Manager's backup ({id, name, notes, tasks: [{text, done}]}).
 * Throws an Error with a readable message when the file is not one of those.
 */
export function parseProjectImport(json: unknown, now = new Date().toISOString()): ImportResult {
  if (!Array.isArray(json) || !json.length) throw new Error("Expected a non-empty list of projects.");
  if (json.every((p) => isObj(p) && isStr(p.id) && isStr(p.name) && Array.isArray(p.tasks) && Array.isArray(p.milestones) && isStr(p.status))) {
    const projects: Project[] = [];
    const tasks: Task[] = [];
    const groupNames: Record<string, string> = {};
    for (const raw of json as ExportedProject[]) {
      // Group ids are local to the exporting install; the group name is what travels.
      const { tasks: ts, group, groupId: _localGroupId, ...p } = raw;
      void _localGroupId;
      if (isStr(group) && group.trim()) groupNames[p.id] = group.trim();
      projects.push(newProject(p, now));
      for (const t of ts as unknown[]) {
        if (!isObj(t) || !isStr(t.id) || !isStr(t.title) || !isStr(t.status)) throw new Error(`A task in "${p.name}" is missing its id, title or status.`);
        const task = t as unknown as Task;
        tasks.push({ ...task, projectId: p.id, source: task.source ?? "user", createdAt: task.createdAt ?? now });
      }
    }
    return { format: "CQ OS", projects, tasks, groupNames };
  }
  if (json.every((p) => isObj(p) && isStr(p.id) && isStr(p.name) && Array.isArray(p.tasks)
      && (p.tasks as unknown[]).every((t) => isObj(t) && isStr(t.text) && typeof t.done === "boolean"))) {
    const projects: Project[] = [];
    const tasks: Task[] = [];
    for (const raw of json as { id: string; name: string; notes?: string; tasks: { text: string; done: boolean }[] }[]) {
      const id = `pm-${raw.id}`; // stable, so importing the same backup again updates instead of duplicating
      projects.push(newProject({ id, name: raw.name, description: raw.notes ?? "", activity: [{ at: now, who: "You", text: "Imported from Project Manager" }] }, now));
      raw.tasks.forEach((t, i) => tasks.push({
        id: `${id}-t${i}`, title: t.text, status: t.done ? "done" : "next", projectId: id, createdAt: now, source: "user",
        ...(t.done ? { completedAt: now } : {}),
      }));
    }
    return { format: "Project Manager", projects, tasks };
  }
  throw new Error("This file isn't a CQ OS or Project Manager projects backup.");
}

/**
 * Merge: add new projects and update ones with the same id (keeping their place in My order).
 * Replace: imported projects become the whole list; tasks of projects no longer present go to Trash.
 * Tasks are matched by id either way, so re-importing a backup does not duplicate them.
 */
export function applyImport(
  projects: Project[], tasks: Task[], imp: ImportResult, mode: "merge" | "replace",
  groups: ProjectGroup[] = [], makeGroupId: () => string = () => "g_" + Math.random().toString(36).slice(2, 10),
): { projects: Project[]; tasks: Task[]; groups: ProjectGroup[] } {
  // Resolve group names to local groups (case-insensitive), creating missing ones at the bottom.
  let nextGroups = [...groups];
  const groupIdFor = (name: string) => {
    const found = nextGroups.find((g) => g.name.toLowerCase() === name.toLowerCase());
    if (found) return found.id;
    const g = { id: makeGroupId(), name, order: Math.max(-1, ...nextGroups.map((x) => x.order)) + 1 };
    nextGroups = [...nextGroups, g];
    return g.id;
  };
  const named = imp.projects.map((p) => {
    const name = imp.groupNames?.[p.id];
    return name ? { ...p, groupId: groupIdFor(name) } : p;
  });
  imp = { ...imp, projects: named };
  const incoming = new Map(imp.projects.map((p) => [p.id, p]));
  let nextProjects: Project[];
  if (mode === "merge") {
    const maxOrder = Math.max(-1, ...projects.map((p, i) => p.order ?? i));
    // Keep the local place (order and group) unless the file names a group.
    const updated = projects.map((p) => {
      const inc = incoming.get(p.id);
      return inc ? { ...inc, order: p.order, groupId: inc.groupId ?? p.groupId } : p;
    });
    const added = imp.projects.filter((p) => !projects.some((x) => x.id === p.id)).map((p, i) => ({ ...p, order: maxOrder + 1 + i }));
    nextProjects = [...updated, ...added];
  } else {
    nextProjects = imp.projects;
  }
  const keep = new Set(nextProjects.map((p) => p.id));
  const importedIds = new Set(imp.tasks.map((t) => t.id));
  const nextTasks = tasks
    .filter((t) => !importedIds.has(t.id))
    .map((t): Task => (t.projectId && !keep.has(t.projectId) && t.status !== "trash" ? { ...t, status: "trash" } : t));
  return { projects: nextProjects, tasks: [...imp.tasks, ...nextTasks], groups: nextGroups };
}

/* ---------- groups ---------- */

export interface GroupSection { group: ProjectGroup | null; projects: Project[] }

export const sortedGroups = (groups: ProjectGroup[]) => [...groups].sort((a, b) => a.order - b.order);

/** Copy of a project without its group (i.e. Ungrouped). */
function ungroup(p: Project): Project {
  const copy = { ...p };
  delete copy.groupId;
  return copy;
}

/**
 * Split already-sorted projects into sections: each group in its order, then Ungrouped
 * (no group, or a group that no longer exists). Ungrouped is omitted when it is empty and
 * groups exist, so a fully grouped board has no stray header.
 */
export function groupSections(projects: Project[], groups: ProjectGroup[]): GroupSection[] {
  const known = new Set(groups.map((g) => g.id));
  const sections: GroupSection[] = sortedGroups(groups).map((g) => ({ group: g, projects: projects.filter((p) => p.groupId === g.id) }));
  const rest = projects.filter((p) => !p.groupId || !known.has(p.groupId));
  if (rest.length || !groups.length) sections.push({ group: null, projects: rest });
  return sections;
}

export function addGroup(groups: ProjectGroup[], name: string, id: string): ProjectGroup[] {
  return [...groups, { id, name: name.trim() || "New group", order: Math.max(-1, ...groups.map((g) => g.order)) + 1 }];
}

export function renameGroup(groups: ProjectGroup[], id: string, name: string): ProjectGroup[] {
  return name.trim() ? groups.map((g) => (g.id === id ? { ...g, name: name.trim() } : g)) : groups;
}

/** Swap a group with its neighbour above (-1) or below (+1) and renumber. */
export function moveGroup(groups: ProjectGroup[], id: string, dir: -1 | 1): ProjectGroup[] {
  const list = sortedGroups(groups);
  const i = list.findIndex((g) => g.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return groups;
  [list[i], list[j]] = [list[j], list[i]];
  return list.map((g, k) => ({ ...g, order: k }));
}

/** Drag a group onto another: it takes that group's place (before it when moving up, after it when moving down). */
export function placeGroup(groups: ProjectGroup[], id: string, targetId: string | undefined): ProjectGroup[] {
  const list = sortedGroups(groups);
  const from = list.findIndex((g) => g.id === id);
  // Dropping on Ungrouped (no target) sends the group to the end; the target's original index is the new slot either way.
  const to = targetId === undefined ? list.length - 1 : list.findIndex((g) => g.id === targetId);
  if (from < 0 || to < 0 || from === to) return groups;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  return list.map((g, k) => ({ ...g, order: k }));
}

/** Delete a group; its projects stay and become Ungrouped. */
export function deleteGroup(groups: ProjectGroup[], projects: Project[], id: string): { groups: ProjectGroup[]; projects: Project[] } {
  return { groups: groups.filter((g) => g.id !== id), projects: projects.map((p) => (p.groupId === id ? ungroup(p) : p)) };
}

/** Put a project in a group (undefined = Ungrouped), after that group's last project in My order. */
export function setProjectGroup(projects: Project[], id: string, groupId: string | undefined): Project[] {
  const ordered = customOrder(projects).filter((p) => p.id !== id);
  const moving = projects.find((p) => p.id === id);
  if (!moving) return projects;
  let at = ordered.length;
  for (let i = ordered.length - 1; i >= 0; i--) if (ordered[i].groupId === groupId) { at = i + 1; break; }
  const placed = groupId ? { ...moving, groupId } : ungroup(moving);
  ordered.splice(at, 0, placed);
  const pos = new Map(ordered.map((p, i) => [p.id, i]));
  return projects.map((p) => ({ ...(p.id === id ? placed : p), order: pos.get(p.id)! }));
}

/**
 * Drag-and-drop onto another card. Within a group this behaves like moveProject (take the
 * target's place); into another group the card lands just before the target and joins its group.
 */
export function moveProjectToCard(projects: Project[], id: string, targetId: string): Project[] {
  const target = projects.find((p) => p.id === targetId);
  const moving = projects.find((p) => p.id === id);
  if (!target || !moving || id === targetId) return projects;
  if ((moving.groupId ?? undefined) === (target.groupId ?? undefined)) return moveProject(projects, id, targetId);
  const placed = target.groupId ? { ...moving, groupId: target.groupId } : ungroup(moving);
  const ordered = customOrder(projects).filter((p) => p.id !== id);
  ordered.splice(ordered.findIndex((p) => p.id === targetId), 0, placed);
  const pos = new Map(ordered.map((p, i) => [p.id, i]));
  return projects.map((p) => ({ ...(p.id === id ? placed : p), order: pos.get(p.id)! }));
}

/**
 * Move task `id` to sit just before (or after) `targetId`. Lists everywhere are
 * filtered views of the one tasks array, so its order is the order you see.
 */
export function moveTaskRelative(tasks: Task[], id: string, targetId: string, after: boolean): Task[] {
  if (id === targetId) return tasks;
  const moving = tasks.find((t) => t.id === id);
  if (!moving) return tasks;
  const rest = tasks.filter((t) => t.id !== id);
  const i = rest.findIndex((t) => t.id === targetId);
  if (i < 0) return tasks;
  rest.splice(after ? i + 1 : i, 0, moving);
  return rest;
}

/* ---------- Board layout (Edit layout on the Projects page) ---------- */

const OPEN_STATUSES = new Set(["inbox", "next", "waiting", "scheduled"]);

/** A card's unfinished tasks, in the order you arranged them (the tasks array order is the priority). */
export function cardTasks(projectId: string, tasks: Task[]): Task[] {
  return tasks.filter((t) => t.projectId === projectId && OPEN_STATUSES.has(t.status));
}

/** Change one card's layout; fields set to their default are dropped so storage stays tidy. */
export function setCardLayout(projects: Project[], id: string, patch: Partial<NonNullable<Project["card"]>>): Project[] {
  return projects.map((p) => {
    if (p.id !== id) return p;
    const merged = { ...p.card, ...patch };
    const card = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined && v !== false)) as Project["card"];
    const { card: _old, ...rest } = p;
    void _old;
    return card && Object.keys(card).length ? { ...rest, card } : rest;
  });
}

/** Restore defaults: every card back to normal size, unpinned, expanded. */
export function resetBoardLayout(projects: Project[]): Project[] {
  return projects.map((p) => {
    if (!p.card) return p;
    const next = { ...p };
    delete next.card;
    return next;
  });
}

/** Split the board into the Pinned section and the rest (pinned cards are not repeated in their group). */
export function splitPinned(projects: Project[]): { pinned: Project[]; rest: Project[] } {
  return { pinned: projects.filter((p) => p.card?.pinned), rest: projects.filter((p) => !p.card?.pinned) };
}
