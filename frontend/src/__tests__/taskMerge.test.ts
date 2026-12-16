import { beforeEach, describe, expect, it } from "vitest";
import { addToOutbox, emptyOutbox, fillRanks, merge3, overlayOutbox, settleOutbox, stampTasks } from "../core/taskMerge";
import { moveTaskRelative } from "../apps/projects/util";
import { store } from "../core/store";
import type { Task } from "../core/types";

const T1 = "2026-12-15T12:00:00.000Z", T2 = "2026-12-15T13:00:00.000Z", T3 = "2026-12-15T14:00:00.000Z";
const t = (id: string, x: Partial<Task> = {}): Task => ({ id, title: id, status: "next", createdAt: T1, source: "user", ...x });
const ids = (ts: Task[]) => ts.map((x) => x.id);

describe("stampTasks", () => {
  const list = fillRanks([t("a"), t("b"), t("c"), t("d")]);

  it("numbers an unranked list like the backend does", () => {
    expect(list.map((x) => x.rank)).toEqual([0, 1, 2, 3]);
    expect(fillRanks([t("n"), t("a", { rank: 0 }), t("m"), t("b", { rank: 1 }), t("z")]).map((x) => x.rank)).toEqual([-1, 0, 0.5, 1, 2]);
  });
  it("sends only the task that was edited", () => {
    const r = stampTasks(list, list.map((x) => (x.id === "b" ? { ...x, notes: "hi" } : x)), T2);
    expect(r.changed).toEqual([{ ...list[1], notes: "hi", updatedAt: T2 }]);
    expect(r.removed).toEqual([]);
  });
  it("moving one task changes one rank, not its edit time", () => {
    const r = stampTasks(list, moveTaskRelative(list, "d", "b", false), T2);
    expect(ids(r.tasks)).toEqual(["a", "d", "b", "c"]);
    expect(ids(r.changed)).toEqual(["d"]);
    expect(r.changed[0]).toMatchObject({ rankedAt: T2 });
    expect(r.changed[0].updatedAt).toBeUndefined();
    const ranks = r.tasks.map((x) => x.rank!);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });
  it("survives endless moves into one gap", () => {
    let ts = list;
    for (let i = 0; i < 200; i++) ts = stampTasks(ts, moveTaskRelative(ts, ts[2].id, ts[1].id, false), T2).tasks;
    const ranks = ts.map((x) => x.rank!);
    expect(new Set(ranks).size).toBe(4);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });
  it("reports removals and unchanged saves", () => {
    expect(stampTasks(list, list.slice(1), T2)).toMatchObject({ changed: [], removed: ["a"] });
    expect(stampTasks(list, [...list], T2)).toMatchObject({ changed: [], removed: [] });
  });
});

describe("repeating tasks", () => {
  const list = fillRanks([t("r", { repeat: "FREQ=DAILY", doOn: "2026-12-15", due: "2026-12-16" }), t("x")]);
  const tick = (ts: Task[], done: boolean, now: string) => stampTasks(ts, ts.map((x) => (x.id === "r" ? { ...x, status: done ? "done" : "next", completedAt: done ? now : undefined } : x)), now);

  it("ticking adds the next one with a predictable id; unticking takes it back", () => {
    const a = tick(list, true, T2);
    expect(a.tasks[0]).toMatchObject({ id: "r~2026-12-16", doOn: "2026-12-16", due: "2026-12-17", status: "next", seriesId: "r" });
    expect(a.tasks[0].completedAt).toBeUndefined();
    const b = tick(a.tasks, false, T3);
    expect(ids(b.tasks)).toEqual(["r", "x"]);
    expect(b.removed).toEqual(["r~2026-12-16"]);
  });
  it("keeps the next one when it has been edited", () => {
    const a = tick(list, true, T2);
    const edited = stampTasks(a.tasks, a.tasks.map((x) => (x.seriesId ? { ...x, notes: "mine" } : x)), T3);
    expect(ids(tick(edited.tasks, false, T3).tasks)).toContain("r~2026-12-16");
  });
});

describe("outbox", () => {
  it("keeps an edit made while the last one was being sent", () => {
    const sent = addToOutbox(emptyOutbox(), [t("a", { updatedAt: T1 }), t("b", { updatedAt: T1 })], [], T1);
    const now = addToOutbox(sent, [t("a", { updatedAt: T2, notes: "newer" })], ["c"], T2);
    const rest = settleOutbox(now, sent);
    expect(Object.keys(rest.changed)).toEqual(["a"]);
    expect(rest.removed).toEqual({ c: T2 });
    expect(overlayOutbox([t("a", { rank: 0 }), t("c", { rank: 1 })], rest)).toEqual([t("a", { updatedAt: T2, notes: "newer" })]);
  });
});

describe("merge3", () => {
  it("settings: names changed here win, the rest comes from the backend", () => {
    expect(merge3({ theme: "dark", a: 1, b: 1 }, { theme: "light", a: 1 }, { theme: "dark", a: 2, b: 1, c: 3 })).toEqual({ theme: "light", a: 2, c: 3 });
  });
  it("records: edits, additions and deletions on both sides are kept", () => {
    const r = (id: string, v = 0) => ({ id, v });
    expect(merge3([r("a"), r("b"), r("c")], [r("new"), r("a", 1), r("c")], [r("a"), r("b"), r("c", 2), r("theirs")])).toEqual([r("new"), r("a", 1), r("c", 2), r("theirs")]);
  });
});

describe("store", () => {
  beforeEach(() => store._resetMemory());
  it("queues task changes but never the sample list a new device starts with", () => {
    expect(Object.keys(store.outbox().changed)).toEqual([]);
    const before = store.get("tasks").length;
    store.set("tasks", (ts) => [t("mine"), ...ts]);
    expect(store.get("tasks")).toHaveLength(before + 1);
    expect(store.get("tasks")[0].id).toBe("mine");
    expect(Object.keys(store.outbox().changed)).toEqual(["mine"]);
  });
});
