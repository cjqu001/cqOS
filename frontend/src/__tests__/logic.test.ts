import { describe, expect, it } from "vitest";
import { mergeGroups } from "../core/backend";
import { placeGroup } from "../apps/projects/util";
import { moveApp } from "../apps/launcher/Launcher";
import { opensInNewTab } from "../core/navLayout";
import { providerName, senderName } from "../core/mail";
import { addDumpItem, moveDumpLine, parseDump, serializeDump, stickyDate, todayTop3 } from "../apps/projects/MindDumpPanel";
import { doneLabel, localStamp } from "../core/dates";
import { validateUrl } from "../apps/launcher/AppEditor";
import { rankForEngage } from "../apps/gtd/Tasks";
import { applyTaskEdit, taskDraft } from "../components/TaskEditor";
import { completeContext, contextSuggestions, parseContext } from "../core/contexts";
import {
  projectProgress, needsAttention, taskCounts, matchesProjectSearch, applyQuickEdit, projectTasks, archiveProject, unarchiveProject,
  deleteProject, sortProjects, moveProject, nudgeProject, exportProjects, parseProjectImport, applyImport,
  addGroup, renameGroup, moveGroup, sortedGroups, groupSections, setProjectGroup, moveProjectToCard, deleteGroup, moveTaskRelative, newProject, cardTasks, setCardLayout, resetBoardLayout, splitPinned,
} from "../apps/projects/util";
import { citeKey, formatVancouver, renderCitations } from "../apps/research/cite";
import { triageScore } from "../apps/comms/Email";
import { findFreeSlot } from "../apps/comms/Calendar";
import { parseGoogleCalendarEmbed } from "../apps/comms/googleEmbed";
import { toMarkdown, wordCount } from "../apps/writing/Writing";
import { buildBriefing } from "../core/briefing";
import { searchAll } from "../core/search";
import { DEFAULT_APPS } from "../data/apps";
import * as seed from "../data/seed";
import { rel } from "../core/dates";
import type { Project, Task } from "../core/types";
import { ROUTES } from "../core/commands";
import { editIdea, filterIdeas, ideaToTask, newIdea, pageTitle, pruneEmpty } from "../core/ideas";
import { DEFAULT_HIDDEN, DEFAULT_PINNED, RESET_NAV, linkedApp, movePinned, navLayout, pinnedPaths, placePinned, toggleHidden, togglePin } from "../core/navLayout";

describe("launcher", () => {
  it("reorders apps and renumbers order", () => {
    const moved = moveApp(DEFAULT_APPS, "jellyfin", "habits");
    const sorted = [...moved].sort((a, b) => a.order - b.order);
    expect(sorted[0].id).toBe("jellyfin");
    expect(sorted.map((a) => a.order)).toEqual(sorted.map((_, i) => i));
  });
  it("validates URLs", () => {
    expect(validateUrl("")).toBeNull();
    expect(validateUrl("http://nas.local:8096")).toBeNull();
    expect(validateUrl("obsidian://open")).toBeNull();
    expect(validateUrl("nas.local")).not.toBeNull();
  });
  it("seeds every handoff launcher category", () => {
    const cats = new Set(DEFAULT_APPS.map((a) => a.category));
    ["productivity", "media", "academic", "communication", "infrastructure", "publishing"].forEach((c) => expect(cats.has(c)).toBe(true));
  });
});

describe("GTD engage", () => {
  const tasks: Task[] = [
    { id: "a", title: "long", status: "next", minutes: 120, energy: "high", createdAt: "", source: "user" },
    { id: "b", title: "due today", status: "next", minutes: 10, energy: "low", due: rel(0), createdAt: "", source: "user" },
    { id: "c", title: "p1", status: "next", minutes: 20, energy: "low", priority: 1, createdAt: "", source: "user" },
    { id: "d", title: "waiting", status: "waiting", createdAt: "", source: "user" },
  ];
  it("filters by time/energy and ranks deadlines first", () => {
    const r = rankForEngage(tasks, { context: "any", minutes: 30, energy: "low" });
    expect(r.map((x) => x.task.id)).toEqual(["b", "c"]);
    expect(r[0].why).toContain("Deadline today");
  });
});

describe("projects", () => {
  const projects = seed.seedProjects();
  const tasks = seed.seedTasks();
  it("computes progress in [0,1]", () => {
    projects.forEach((p) => { const v = projectProgress(p, tasks); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); });
    expect(projectProgress(projects.find((p) => p.status === "completed")!, tasks)).toBe(1);
  });
  it("flags projects without a next action", () => {
    const blog = projects.find((p) => p.id === "p6")!;
    expect(needsAttention(blog, tasks)).toContain("No next action");
  });
  it("counts checklist tasks and searches task titles", () => {
    const p = projects.find((x) => projectTasks(x.id, tasks).length >= 2)!;
    const list = projectTasks(p.id, tasks);
    expect(taskCounts(p.id, tasks)).toEqual({ done: list.filter((t) => t.status === "done").length, total: list.length });
    expect(matchesProjectSearch(p, tasks, list[0].title.toUpperCase())).toBe(true);
    expect(matchesProjectSearch(p, tasks, "zz-no-such-thing-zz")).toBe(false);
    expect(matchesProjectSearch(p, tasks, "  ")).toBe(true);
  });
  it("applies a quick edit: tick, untick, rename, remove to trash, add", () => {
    const p = projects.find((x) => projectTasks(x.id, tasks).length >= 2)!;
    const [a, b] = projectTasks(p.id, tasks);
    const base = tasks.map((t) => (t.id === a.id ? { ...t, status: "next" as const } : t.id === b.id ? { ...t, status: "done" as const } : t));
    const now = "2026-12-02T10:00:00.000Z";
    const r = applyQuickEdit(p, base, {
      name: "  Renamed  ", description: "New notes",
      items: [{ id: a.id, title: "Ticked", done: true }, { id: b.id, title: b.title, done: false, removed: true }, { title: "Brand new", done: false }, { title: "   ", done: false }],
    }, now, () => "t_new");
    expect(r.project.name).toBe("Renamed");
    expect(r.project.description).toBe("New notes");
    const ra = r.tasks.find((t) => t.id === a.id)!;
    expect(ra).toMatchObject({ title: "Ticked", status: "done", completedAt: now, context: a.context });
    expect(r.tasks.find((t) => t.id === b.id)!.status).toBe("trash");
    expect(r.tasks.filter((t) => t.id === "t_new")).toEqual([expect.objectContaining({ title: "Brand new", status: "next", projectId: p.id, source: "user" })]);
    expect(r.tasks.length).toBe(base.length + 1);
    const back = applyQuickEdit(r.project, r.tasks, { name: "Renamed", description: "", items: [{ id: a.id, title: "Ticked", done: false }] }, now);
    expect(back.tasks.find((t) => t.id === a.id)).toMatchObject({ status: "next", completedAt: undefined });
  });
  it("archives and restores the previous status", () => {
    const onHold = projects.find((p) => p.status === "on-hold")!;
    const a = archiveProject(onHold);
    expect(a.status).toBe("archived");
    expect(needsAttention({ ...a }, tasks)).toEqual([]);
    const r = unarchiveProject(a);
    expect(r.status).toBe("on-hold");
    expect(r).not.toHaveProperty("statusBeforeArchive");
    expect(unarchiveProject({ ...a, statusBeforeArchive: undefined }).status).toBe("active");
  });
  it("deletes a project and sends its tasks to Trash", () => {
    const p = projects.find((x) => projectTasks(x.id, tasks).length)!;
    const r = deleteProject(projects, tasks, p.id);
    expect(r.projects.some((x) => x.id === p.id)).toBe(false);
    expect(r.tasks.length).toBe(tasks.length);
    expect(r.tasks.filter((t) => t.projectId === p.id).every((t) => t.status === "trash")).toBe(true);
    expect(r.tasks.filter((t) => t.projectId !== p.id)).toEqual(tasks.filter((t) => t.projectId !== p.id));
  });
  it("sorts by mode and keeps a manual order", () => {
    const ids = (ps: { id: string }[]) => ps.map((p) => p.id);
    expect(ids(sortProjects(projects, tasks, "custom"))).toEqual(ids(projects));
    const byName = sortProjects(projects, tasks, "name").map((p) => p.name);
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })));
    expect(sortProjects(projects, tasks, "priority").map((p) => p.priority)).toEqual([...projects.map((p) => p.priority)].sort());
    const last = projects[projects.length - 1];
    const moved = moveProject(projects, last.id, projects[0].id);
    expect(ids(sortProjects(moved, tasks, "custom"))[0]).toBe(last.id);
    expect(ids(sortProjects(moved, tasks, "custom")).slice(1)).toEqual(ids(projects).slice(0, -1));
    const nudged = nudgeProject(moved, moved, last.id, 1);
    expect(ids(sortProjects(nudged, tasks, "custom")).slice(0, 2)).toEqual([projects[0].id, last.id]);
    expect(nudgeProject(nudged, nudged, projects[0].id, -1)).toBe(nudged); // already first
  });
  it("round-trips its own export and merges without duplicates", () => {
    const data = JSON.parse(JSON.stringify(exportProjects(projects.slice(0, 2), tasks)));
    const imp = parseProjectImport(data);
    expect(imp.format).toBe("CQ OS");
    expect(imp.projects.map((p) => p.id)).toEqual(projects.slice(0, 2).map((p) => p.id));
    const merged = applyImport(projects, tasks, imp, "merge");
    expect(merged.projects.length).toBe(projects.length);
    expect(merged.tasks.length).toBe(tasks.length);
    const replaced = applyImport(projects, tasks, imp, "replace");
    expect(replaced.projects.length).toBe(2);
    const dropped = new Set(projects.slice(2).map((p) => p.id));
    expect(replaced.tasks.filter((t) => t.projectId && dropped.has(t.projectId)).every((t) => t.status === "trash")).toBe(true);
  });
  it("imports a Project Manager backup idempotently", () => {
    const pm = [{ id: "abc", name: "Kitchen", notes: "Redo cabinets", tasks: [{ text: "Measure", done: true }, { text: "Order doors", done: false }] }];
    const imp = parseProjectImport(pm, "2026-12-02T00:00:00.000Z");
    expect(imp.format).toBe("Project Manager");
    expect(imp.projects[0]).toMatchObject({ id: "pm-abc", name: "Kitchen", description: "Redo cabinets", status: "active" });
    expect(imp.tasks.map((t) => [t.title, t.status])).toEqual([["Measure", "done"], ["Order doors", "next"]]);
    const once = applyImport(projects, tasks, imp, "merge");
    const twice = applyImport(once.projects, once.tasks, parseProjectImport(pm), "merge");
    expect(twice.projects.length).toBe(projects.length + 1);
    expect(twice.tasks.length).toBe(tasks.length + 2);
    expect(twice.projects.find((p) => p.id === "pm-abc")!.order).toBe(once.projects.find((p) => p.id === "pm-abc")!.order);
  });
  it("rejects files that are not project backups", () => {
    expect(() => parseProjectImport({ projects: [] })).toThrow(/list of projects/);
    expect(() => parseProjectImport([])).toThrow(/list of projects/);
    expect(() => parseProjectImport([{ id: "x", name: "y", tasks: [{ text: 1 }] }])).toThrow(/isn't a CQ OS/);
  });
});

describe("project groups", () => {
  const projects = seed.seedProjects();
  const tasks = seed.seedTasks();
  const ids = (ps: { id: string }[]) => ps.map((p) => p.id);
  const [p1, p2, p3] = projects;

  it("adds, renames and reorders groups", () => {
    let g = addGroup([], "Work", "g1");
    g = addGroup(g, "  Home ", "g2");
    g = addGroup(g, "", "g3");
    expect(sortedGroups(g).map((x) => x.name)).toEqual(["Work", "Home", "New group"]);
    expect(renameGroup(g, "g1", "  ")).toBe(g); // blank names are ignored
    g = renameGroup(g, "g1", "Clinic");
    g = moveGroup(g, "g3", -1);
    expect(sortedGroups(g).map((x) => x.id)).toEqual(["g1", "g3", "g2"]);
    expect(moveGroup(g, "g1", -1)).toBe(g); // already at the top
  });

  it("splits projects into sections, Ungrouped last and only when needed", () => {
    expect(groupSections(projects, [])).toEqual([{ group: null, projects }]);
    const groups = addGroup(addGroup([], "A", "a"), "B", "b");
    let ps = setProjectGroup(projects, p1.id, "b");
    ps = setProjectGroup(ps, p2.id, "a");
    const sorted = sortProjects(ps, tasks, "custom");
    const sec = groupSections(sorted, groups);
    expect(sec.map((s) => s.group?.id ?? null)).toEqual(["a", "b", null]);
    expect(ids(sec[0].projects)).toEqual([p2.id]);
    expect(ids(sec[1].projects)).toEqual([p1.id]);
    expect(sec[2].projects).toHaveLength(projects.length - 2);
    // A project pointing at a deleted group falls back to Ungrouped.
    const orphan = groupSections(sorted.map((p) => (p.id === p1.id ? { ...p, groupId: "gone" } : p)), groups);
    expect(ids(orphan[2].projects)).toContain(p1.id);
    // Fully grouped: no Ungrouped section.
    const all = groupSections(sorted.map((p) => ({ ...p, groupId: "a" })), groups);
    expect(all.map((s) => s.group?.id)).toEqual(["a", "b"]);
  });

  it("appends a project to the end of its new group and supports Ungrouped", () => {
    let ps = setProjectGroup(projects, p1.id, "a");
    ps = setProjectGroup(ps, p3.id, "a");
    const inA = sortProjects(ps, tasks, "custom").filter((p) => p.groupId === "a");
    expect(ids(inA)).toEqual([p1.id, p3.id]);
    const back = setProjectGroup(ps, p1.id, undefined);
    expect(back.find((p) => p.id === p1.id)).not.toHaveProperty("groupId");
    expect(new Set(back.map((p) => p.order)).size).toBe(projects.length); // orders stay unique
  });

  it("dragging onto a card takes its place and its group", () => {
    const ps = setProjectGroup(projects, p2.id, "a");
    const r = moveProjectToCard(ps, p1.id, p2.id);
    expect(r.find((p) => p.id === p1.id)!.groupId).toBe("a");
    const inA = sortProjects(r, tasks, "custom").filter((p) => p.groupId === "a");
    expect(ids(inA)).toEqual([p1.id, p2.id]);
    const out = moveProjectToCard(r, p1.id, p3.id);
    expect(out.find((p) => p.id === p1.id)).not.toHaveProperty("groupId");
  });

  it("deleting a group keeps its projects (Ungrouped)", () => {
    const groups = addGroup([], "A", "a");
    const ps = setProjectGroup(projects, p1.id, "a");
    const r = deleteGroup(groups, ps, "a");
    expect(r.groups).toEqual([]);
    expect(r.projects).toHaveLength(projects.length);
    expect(r.projects.find((p) => p.id === p1.id)).not.toHaveProperty("groupId");
  });

  it("carries groups through export/import by name", () => {
    const groups = addGroup([], "Clinic", "g-local");
    const ps = setProjectGroup(projects, p1.id, "g-local");
    const data = JSON.parse(JSON.stringify(exportProjects(ps.filter((p) => p.id === p1.id), tasks, groups)));
    expect(data[0].group).toBe("Clinic");
    expect(data[0]).not.toHaveProperty("groupId");
    const imp = parseProjectImport(data);
    // Into an install with a same-named group (different case): reuse it.
    const existing = [{ id: "g-other", name: "clinic", order: 0 }];
    const r1 = applyImport(projects, tasks, imp, "merge", existing, () => "new");
    expect(r1.groups).toEqual(existing);
    expect(r1.projects.find((p) => p.id === p1.id)!.groupId).toBe("g-other");
    // Into an install without it: create the group.
    const r2 = applyImport(projects, tasks, imp, "merge", [], () => "g-new");
    expect(r2.groups).toEqual([{ id: "g-new", name: "Clinic", order: 0 }]);
    expect(r2.projects.find((p) => p.id === p1.id)!.groupId).toBe("g-new");
    // A file without groups leaves a project's local group alone.
    const plain = parseProjectImport(JSON.parse(JSON.stringify(exportProjects([p1], tasks))));
    expect(applyImport(ps, tasks, plain, "merge", groups).projects.find((p) => p.id === p1.id)!.groupId).toBe("g-local");
  });
});

describe("citations & writing", () => {
  const refs = seed.seedReferences();
  it("builds cite keys and numbered citations", () => {
    expect(citeKey(refs[0])).toBe("nguyen2024");
    const r = renderCitations("A [@nguyen2024] and B [@schmidt2022] and A again [@nguyen2024].", refs);
    expect(r.text).toBe("A [1] and B [2] and A again [1].");
    expect(r.order).toEqual(["nguyen2024", "schmidt2022"]);
    expect(formatVancouver(refs[0])).toContain("J Gen Intern Med. 2024");
  });
  it("counts words and exports markdown", () => {
    expect(wordCount("  one two   three ")).toBe(3);
    const md = toMarkdown(seed.seedManuscripts()[0], ["Ref one"]);
    expect(md).toMatch(/^# Telehealth/);
    expect(md).toContain("## References");
  });
});

describe("email, calendar, briefing, search", () => {
  it("scores high-priority unread project mail above newsletters", () => {
    const e = seed.seedEmails();
    expect(triageScore(e[0])).toBeGreaterThan(triageScore(e.find((x) => x.from === "Newsletter")!));
  });
  it("finds a free slot that does not clash", () => {
    const from = new Date(); from.setHours(8, 0, 0, 0);
    const busy = [{ start: new Date(from).toISOString(), end: new Date(from.getTime() + 2 * 3600_000).toISOString() }];
    const s = findFreeSlot(busy, 60, from);
    expect(s.getTime()).toBeGreaterThanOrEqual(from.getTime() + 2 * 3600_000);
  });
  it("builds a briefing from local data", () => {
    const b = buildBriefing({ tasks: seed.seedTasks(), events: seed.seedEvents(), emails: seed.seedEmails(), projects: seed.seedProjects(), habits: seed.seedHabits() });
    expect(b.lines.length).toBeGreaterThan(3);
    expect(b.spoken).toContain("GTD inbox");
  });
  it("searches across collections", () => {
    const r = searchAll("telehealth", { tasks: seed.seedTasks(), projects: seed.seedProjects(), notes: seed.seedNotes(), refs: seed.seedReferences(), files: seed.seedFiles(), emails: seed.seedEmails() });
    expect(r[0].group).toBe("Projects");
    expect(new Set(r.map((x) => x.group)).size).toBeGreaterThan(2);
  });
});

describe("habit tracker feed (live adapter)", async () => {
  const { liveToHabits, cellLabel } = await import("../core/habitFeed");
  const rec = (over: Partial<import("../core/habitFeed").LiveHabitRecord> = {}) => ({
    id: "ht-1", trackerId: 1, name: "pushup", unit: "count", target: 1, inputType: "number", color: "#123456",
    values: { "2026-11-20": 5, "2026-11-21": 0, "2026-11-22": 0 }, missed: { "2026-11-22": true }, ...over,
  });

  it("marks a day done only when a positive value was logged and not missed", () => {
    const [h] = liveToHabits([rec()]);
    expect(h.source).toBe("live");
    expect(h.log).toEqual({ "2026-11-20": true });
  });

  it("labels cells with the logged value, a check, zero, missed or blank", () => {
    const [h] = liveToHabits([rec({ values: { a: 12, b: 1, c: 0, d: 0, e: 1500 }, missed: { d: true } })]);
    expect(cellLabel(h, "a")).toEqual({ text: "12", tone: "on" });
    expect(cellLabel(h, "b")).toEqual({ text: "✓", tone: "on" });
    expect(cellLabel(h, "c")).toEqual({ text: "0", tone: "zero" });
    expect(cellLabel(h, "d")).toEqual({ text: "–", tone: "missed" });
    expect(cellLabel(h, "e").text).toBe("1.5k");
    expect(cellLabel(h, "z")).toEqual({ text: "", tone: "empty" });
  });
});

describe("task editor", () => {
  const base: Task = { id: "x", title: "Old", status: "next", createdAt: "2026-01-01", source: "user", context: "@calls", minutes: 10, priority: 2 };
  it("round-trips a task through the draft unchanged", () => {
    expect(applyTaskEdit(base, taskDraft(base), "now")).toEqual({ ...base, completedAt: undefined });
  });
  it("trims, clears blanks and parses numbers", () => {
    const d = { ...taskDraft(base), title: "  New title ", context: "", minutes: "abc", priority: "1" as const, due: "2026-12-10", notes: " hi " };
    const t = applyTaskEdit(base, d, "now");
    expect(t).toMatchObject({ title: "New title", context: undefined, minutes: undefined, priority: 1, due: "2026-12-10", notes: "hi" });
  });
  it("keeps the old title when the new one is blank", () => {
    expect(applyTaskEdit(base, { ...taskDraft(base), title: "  " }, "now").title).toBe("Old");
  });
  it("stamps completedAt on done and clears it when reopened", () => {
    const done = applyTaskEdit(base, { ...taskDraft(base), status: "done" }, "T1");
    expect(done.completedAt).toBe("T1");
    expect(applyTaskEdit(done, { ...taskDraft(done), status: "done" }, "T2").completedAt).toBe("T1");
    expect(applyTaskEdit(done, { ...taskDraft(done), status: "next" }, "T3").completedAt).toBeUndefined();
  });
});

describe("task drag reorder", () => {
  const mk = (id: string): Task => ({ id, title: id, status: "next", createdAt: "", source: "user" });
  const ids = (ts: Task[]) => ts.map((t) => t.id).join("");
  const ts = ["a", "b", "c", "d"].map(mk);
  it("moves before or after a target", () => {
    expect(ids(moveTaskRelative(ts, "d", "b", false))).toBe("adbc");
    expect(ids(moveTaskRelative(ts, "a", "c", true))).toBe("bcad");
    expect(ids(moveTaskRelative(ts, "a", "d", true))).toBe("bcda");
  });
  it("is a no-op for itself or unknown ids", () => {
    expect(moveTaskRelative(ts, "b", "b", true)).toBe(ts);
    expect(moveTaskRelative(ts, "x", "b", true)).toBe(ts);
    expect(moveTaskRelative(ts, "a", "x", true)).toBe(ts);
  });
});

describe("task contexts", () => {
  it("pulls a typed @context out of the title", () => {
    expect(parseContext("call the dean @calls")).toEqual({ title: "call the dean", context: "@calls" });
    expect(parseContext("@Errands pick up badge")).toEqual({ title: "pick up badge", context: "@errands" });
    expect(parseContext("buy milk")).toEqual({ title: "buy milk" });
    expect(parseContext("email bob@example.com")).toEqual({ title: "email bob@example.com" });
  });
  it("keeps a context that is not in the list", () => {
    expect(parseContext("print poster @library")).toEqual({ title: "print poster", context: "@library" });
  });
  it("suggests contexts for a trailing @partial and completes it", () => {
    expect(contextSuggestions("call dean @ca")).toEqual(["@calls"]);
    expect(contextSuggestions("call dean @")).toHaveLength(7);
    expect(contextSuggestions("call dean")).toEqual([]);
    expect(contextSuggestions("call @calls")).toEqual([]);
    expect(completeContext("call dean @ca", "@calls")).toBe("call dean @calls ");
  });
});

describe("Google Calendar embed", () => {
  const base = "https://calendar.google.com/calendar/embed";
  it("accepts the public URL and adds a time zone", () => {
    const r = parseGoogleCalendarEmbed(`${base}?src=me%40gmail.com`, "America/New_York");
    expect(r).toEqual({ ok: true, url: `${base}?src=me%40gmail.com&ctz=America%2FNew_York` });
  });
  it("keeps an existing time zone", () => {
    const r = parseGoogleCalendarEmbed(`${base}?src=a%40b.com&ctz=Europe%2FLondon`, "America/New_York");
    expect(r.ok && r.url).toBe(`${base}?src=a%40b.com&ctz=Europe%2FLondon`);
  });
  it("pulls the address out of the iframe embed code", () => {
    const r = parseGoogleCalendarEmbed(`<iframe src="${base}?src=a%40b.com&amp;ctz=UTC" style="border: 0" width="800"></iframe>`);
    expect(r.ok && r.url).toBe(`${base}?src=a%40b.com&ctz=UTC`);
  });
  it("builds the URL from a bare calendar ID", () => {
    const r = parseGoogleCalendarEmbed("abc123@group.calendar.google.com");
    expect(r.ok && r.url).toBe(`${base}?src=abc123%40group.calendar.google.com`);
  });
  it("refuses the secret iCal address, other sites and junk", () => {
    expect(parseGoogleCalendarEmbed("https://calendar.google.com/calendar/ical/x%40y.com/private-abc/basic.ics").ok).toBe(false);
    expect(parseGoogleCalendarEmbed("https://evil.example/calendar/embed?src=x").ok).toBe(false);
    expect(parseGoogleCalendarEmbed("http://calendar.google.com/calendar/embed?src=x").ok).toBe(false);
    expect(parseGoogleCalendarEmbed(`${base}?mode=WEEK`).ok).toBe(false);
    expect(parseGoogleCalendarEmbed("hello").ok).toBe(false);
    expect(parseGoogleCalendarEmbed("  ").ok).toBe(false);
  });
});

describe("mergeGroups", () => {
  it("keeps browser-only groups and lets the server copy win on the same id", () => {
    const local = [{ id: "a", name: "Local A", order: 0 }, { id: "b", name: "Only local", order: 1 }];
    const remote = [{ id: "a", name: "Server A", order: 0 }, { id: "c", name: "Only server", order: 2 }];
    expect(mergeGroups(local, remote)).toEqual([
      { id: "a", name: "Server A", order: 0 },
      { id: "b", name: "Only local", order: 1 },
      { id: "c", name: "Only server", order: 2 },
    ]);
  });
});

describe("placeGroup", () => {
  const g = (ids: string[]) => ids.map((id, order) => ({ id, name: id, order }));
  const ids = (list: { id: string; order: number }[]) => [...list].sort((a, b) => a.order - b.order).map((x) => x.id);
  it("moves a group up into the target's place", () => expect(ids(placeGroup(g(["a", "b", "c"]), "c", "a"))).toEqual(["c", "a", "b"]));
  it("moves a group down into the target's place", () => expect(ids(placeGroup(g(["a", "b", "c"]), "a", "c"))).toEqual(["b", "c", "a"]));
  it("sends a group dropped on Ungrouped to the end", () => expect(ids(placeGroup(g(["a", "b", "c"]), "a", undefined))).toEqual(["b", "c", "a"]));
  it("ignores dropping a group on itself", () => expect(ids(placeGroup(g(["a", "b"]), "a", "a"))).toEqual(["a", "b"]));
});

describe("project board layout", () => {
  const proj = (id: string, extra: Partial<Project> = {}): Project => ({ ...newProject({ id, name: id }, "2026-01-01"), ...extra });
  const task = (id: string, projectId: string, status: Task["status"]): Task => ({ id, title: id, status, projectId, createdAt: "", source: "user" });
  it("lists a card's unfinished tasks in stored order", () => {
    const ts = [task("a", "p", "next"), task("b", "p", "done"), task("c", "q", "next"), task("d", "p", "waiting"), task("e", "p", "someday"), task("f", "p", "trash")];
    expect(cardTasks("p", ts).map((t) => t.id)).toEqual(["a", "d"]);
  });
  it("sets and clears card layout, dropping defaults", () => {
    let ps = [proj("p"), proj("q")];
    ps = setCardLayout(ps, "p", { size: "wide", pinned: true });
    expect(ps[0].card).toEqual({ size: "wide", pinned: true });
    ps = setCardLayout(ps, "p", { pinned: false, size: undefined });
    expect(ps[0].card).toBeUndefined();
    expect(ps[1]).toEqual(proj("q"));
  });
  it("restores defaults and splits pinned cards", () => {
    const ps = [proj("p", { card: { pinned: true } }), proj("q"), proj("r", { card: { size: "full" } })];
    expect(splitPinned(ps).pinned.map((p) => p.id)).toEqual(["p"]);
    expect(splitPinned(ps).rest.map((p) => p.id)).toEqual(["q", "r"]);
    expect(resetBoardLayout(ps).every((p) => !p.card)).toBe(true);
  });
});

describe("sidebar layout", () => {
  const paths = (rs: { path: string }[]) => rs.map((r) => r.path);
  it("defaults to Today, Projects, Knowledge, Apps, hides merged and retired pages, rest under More", () => {
    const l = navLayout(ROUTES, {});
    expect(paths(l.pinned)).toEqual(DEFAULT_PINNED);
    expect(l.more.length).toBe(ROUTES.length - DEFAULT_PINNED.length - DEFAULT_HIDDEN.length);
    expect(new Set(paths(l.hidden))).toEqual(new Set(DEFAULT_HIDDEN));
    expect(paths(l.more)).not.toContain("/zotero");
  });
  it("pins, reorders, hides and restores", () => {
    let p = togglePin({}, "/calendar");
    expect(pinnedPaths(p).at(-1)).toBe("/calendar");
    p = movePinned(p, "/calendar", -1);
    expect(pinnedPaths(p).slice(-2)).toEqual(["/calendar", "/knowledge"]);
    p = placePinned(p, "/calendar", "/launcher");
    expect(pinnedPaths(p)[0]).toBe("/calendar");
    p = toggleHidden(p, "/calendar");
    expect(pinnedPaths(p)).not.toContain("/calendar");
    expect(paths(navLayout(ROUTES, p).hidden)).toContain("/calendar");
    p = togglePin(p, "/calendar");
    expect(p.sidebarHidden).toEqual(DEFAULT_HIDDEN);
    p = toggleHidden(p, "/inbox");
    expect(paths(navLayout(ROUTES, p).more)).toContain("/inbox");
    expect(navLayout(ROUTES, { ...p, ...RESET_NAV }).pinned.map((r) => r.path)).toEqual(DEFAULT_PINNED);
  });
  it("never hides Today or Settings", () => {
    expect(toggleHidden({}, "/settings")).toEqual({});
    expect(navLayout(ROUTES, { sidebarHidden: ["/settings"] }).more.some((r) => r.path === "/settings")).toBe(true);
  });
  it("links a page to a registry app only when that app has a URL", () => {
    const apps = [
      { id: "wiki", url: "http://wiki.lan" },
      { id: "empty", url: "" },
    ] as unknown as Parameters<typeof linkedApp>[2];
    expect(linkedApp("/knowledge", { "/knowledge": "wiki" }, apps)?.id).toBe("wiki");
    expect(linkedApp("/knowledge", { "/knowledge": "empty" }, apps)).toBeUndefined();
    expect(linkedApp("/knowledge", { "/knowledge": "gone" }, apps)).toBeUndefined();
    expect(linkedApp("/knowledge", undefined, apps)).toBeUndefined();
  });
});

describe("ideas", () => {
  const now = "2026-12-07T10:00:00.000Z";
  it("names the page an idea came from", () => {
    expect(pageTitle("/projects/p1", ROUTES)).toBe("Projects/To-Dos");
    expect(pageTitle("/today", ROUTES)).toBe("Today");
    expect(pageTitle("/nowhere", ROUTES)).toBe("/nowhere");
  });
  it("edits, prunes empty ones and searches newest first", () => {
    const a = { ...newIdea("first", "/", "Today", "2026-12-01T00:00:00Z"), id: "a" };
    const b = { ...newIdea("second about grants", "/projects", "Projects", "2026-12-02T00:00:00Z"), id: "b" };
    let xs = editIdea([a, b], "a", "first, revised", now);
    expect(xs[0]).toMatchObject({ text: "first, revised", updatedAt: now });
    expect(editIdea(xs, "b", b.text, now)[1]).toBe(xs[1]);
    expect(filterIdeas(xs, "").map((i) => i.id)).toEqual(["b", "a"]);
    expect(filterIdeas(xs, "projects").map((i) => i.id)).toEqual(["b"]);
    xs = editIdea(xs, "a", "  ", now);
    expect(pruneEmpty(xs).map((i) => i.id)).toEqual(["b"]);
  });
  it("turns an idea into an inbox task, first line as the title", () => {
    const t = ideaToTask({ ...newIdea("Ask about the grant\nDeadline is in March", "/projects", "Projects", now), id: "x" }, now);
    expect(t).toMatchObject({ id: "t-x", title: "Ask about the grant", status: "inbox", kind: "idea" });
    expect(t.notes).toBe("Deadline is in March\n\nFrom an idea on Projects, 2026-12-07.");
  });
});

import { groupByMonth, lastDay, monthHours, scheduleGap, sourceShort, type ResidencyEvent } from "../apps/comms/Residency";
import { buildCommands, interpret } from "../core/commands";

describe("residency schedule", () => {
  const ev = (o: Partial<ResidencyEvent>): ResidencyEvent => ({ uid: Math.random().toString(), title: "x", start: "", end: "", source: "New Innovations", ...o });
  const block = ev({ title: "Obstetrics", start: "2026-09-21", end: "2026-10-19", allDay: true });
  const shift = ev({ title: "OB Inpatient", start: "2026-09-21T11:00:00Z", end: "2026-09-21T23:30:00Z", source: "Google Calendar" });

  it("treats all-day ends as exclusive", () => {
    expect(lastDay(block)).toBe("2026-10-18");
    expect(lastDay(ev({ start: "2026-10-22", end: "2026-10-22", allDay: true }))).toBe("2026-10-22");
  });

  it("shows the gap from the start of residency to the first known event", () => {
    expect(scheduleGap([block, shift])).toEqual({ from: "2026-07-01", to: "2026-09-20" });
    expect(scheduleGap([ev({ start: "2026-07-01", end: "2026-07-02", allDay: true })])).toBeNull();
  });

  it("lists every month from July, with blocks in each month they touch", () => {
    const months = groupByMonth([block, shift]);
    expect(months.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10"]);
    expect(months[0].blocks).toHaveLength(0);
    expect(months[2].blocks[0].title).toBe("Obstetrics");
    expect(months[3].blocks[0].title).toBe("Obstetrics");
    expect(months[2].days[0].events[0].source).toBe("Google Calendar");
  });

  it("labels the duty-hours log and totals its logged hours per month", () => {
    const log = "New Innovations duty-hours log (export 7 Dec 2026)";
    expect(sourceShort(log)).toBe("NI hours log");
    expect(sourceShort("New Innovations")).toBe("NI");
    expect(sourceShort("Google Calendar (copy made 28 Sep 2026)")).toBe("Google copy");
    const nights = ev({ title: "Night Call", start: "2026-06-29T20:00:00-04:00", end: "2026-06-30T08:00:00-04:00", source: log, hours: 12 });
    const pto = ev({ title: "Paid Time Off", start: "2026-07-27", end: "2026-07-28", allDay: true, source: log, hours: 24 });
    const months = groupByMonth([nights, pto]);
    expect(months.map((m) => m.month)).toEqual(["2026-06", "2026-07"]); // starts at the first event, even before July
    expect(monthHours(months[1])).toBe(24);
    expect(monthHours(groupByMonth([block, shift])[2])).toBeNull();
  });

  it("is reachable by voice", () => {
    expect(interpret("show my residency schedule", buildCommands(DEFAULT_APPS))?.command.id).toBe("act:residency-schedule");
  });
});

describe("opensInNewTab", () => {
  it("opens every app in a new tab by default, even ones set to Current tab", () => {
    expect(opensInNewTab({ openIn: "new" })).toBe(true);
    expect(opensInNewTab({ openIn: "same" })).toBe(true);
  });
  it("honours Current tab only when the setting allows it", () => {
    expect(opensInNewTab({ openIn: "same" }, true)).toBe(false);
    expect(opensInNewTab({ openIn: "new" }, true)).toBe(true);
  });
});

describe("Mind dump checklist", () => {
  it("reads plain lines, bullets and task-list lines as checkbox items and keeps headings", () => {
    const lines = parseDump("# Later\nplain line\n- bullet\n- [x] finished\n\n* [ ] open");
    expect(lines).toEqual([
      { kind: "heading", text: "Later", level: 1 },
      { kind: "item", text: "plain line", done: false },
      { kind: "item", text: "bullet", done: false },
      { kind: "item", text: "finished", done: true },
      { kind: "item", text: "open", done: false },
    ]);
    expect(serializeDump(lines)).toBe("# Later\n- [ ] plain line\n- [ ] bullet\n- [x] finished\n- [ ] open");
    expect(parseDump(serializeDump(lines))).toEqual(lines);
  });
  it("adds new items on top (under a leading heading) and moves items", () => {
    const lines = parseDump("# A\n- one\n- two");
    expect(serializeDump(addDumpItem(lines, "new"))).toBe("# A\n- [ ] new\n- [ ] one\n- [ ] two");
    expect(serializeDump(moveDumpLine(lines, 2, 1))).toBe("# A\n- [ ] two\n- [ ] one");
    expect(moveDumpLine(lines, 5, 0)).toBe(lines);
  });
});

describe("Top 3 sticky note", () => {
  it("formats the date like Monday-Dec-14-2026", () => {
    expect(stickyDate(new Date(2026, 11, 14, 9))).toBe("Monday-Dec-14-2026");
  });
  it("shows today's items and starts blank on a new day", () => {
    const top3 = { date: "2026-12-14", items: ["Present case", "Call lab"], done: [true] };
    expect(todayTop3(top3, "2026-12-14")).toEqual({ items: ["Present case", "Call lab", ""], done: [true, false, false] });
    expect(todayTop3(top3, "2026-12-15")).toEqual({ items: ["", "", ""], done: [false, false, false] });
  });
});

describe("live mail helpers", () => {
  it("shows the sender's name and where Reply goes", () => {
    expect(senderName("Dr. Lee <lee@example.org>")).toBe("Dr. Lee");
    expect(senderName("\"Lab, Results\" <lab@x.org>")).toBe("Lab, Results");
    expect(senderName("plain@x.org")).toBe("plain@x.org");
    expect(providerName({ webLink: "https://mail.google.com/mail/u/0/#all/ff" })).toBe("Gmail");
    expect(providerName({ webLink: "https://outlook.office365.com/owa/?ItemID=1" })).toBe("Outlook");
  });
});

describe("done times", () => {
  it("keeps the time a Mind dump item was ticked through the Markdown", () => {
    const md = "- [x] call the lab (done 2026-12-14 15:42)\n- [ ] email Ben";
    const lines = parseDump(md);
    expect(lines[0]).toEqual({ kind: "item", text: "call the lab", done: true, doneAt: "2026-12-14 15:42" });
    expect(serializeDump(lines)).toBe(md);
  });

  it("formats done stamps with the day and time", () => {
    expect(localStamp(new Date(2026, 11, 14, 9, 5))).toBe("2026-12-14 09:05");
    const label = doneLabel("2026-12-14 15:42");
    expect(label).toMatch(/^Done Mon, Dec 14 · 3:42\sPM$/);
    expect(doneLabel("nonsense")).toBe("");
  });
});
