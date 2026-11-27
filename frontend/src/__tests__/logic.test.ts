import { describe, expect, it } from "vitest";
import { moveApp } from "../apps/launcher/Launcher";
import { validateUrl } from "../apps/launcher/AppEditor";
import { rankForEngage } from "../apps/gtd/Tasks";
import { projectProgress, needsAttention } from "../apps/projects/util";
import { citeKey, formatVancouver, renderCitations } from "../apps/research/cite";
import { triageScore } from "../apps/comms/Email";
import { findFreeSlot } from "../apps/comms/Calendar";
import { toMarkdown, wordCount } from "../apps/writing/Writing";
import { buildBriefing } from "../core/briefing";
import { searchAll } from "../core/search";
import { DEFAULT_APPS } from "../data/apps";
import * as seed from "../data/seed";
import { rel } from "../core/dates";
import type { Task } from "../core/types";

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
