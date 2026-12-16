import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectBackend, refresh } from "../core/backend";
import { store } from "../core/store";
import type { Task } from "../core/types";

/** A stand-in backend: one document store with revisions; `down` makes it unreachable. */
const server = { down: false, n: 0, docs: {} as Record<string, unknown>, revs: {} as Record<string, string>, taskPuts: [] as Task[][] };
const put = (k: string, v: unknown) => { server.docs[k] = v; server.revs[k] = `r${++server.n}`; return server.revs[k]; };
const reply = (v: unknown, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(v) });

async function fakeFetch(url: string, init?: { method?: string; body?: string }) {
  if (server.down) throw new TypeError("Failed to fetch");
  const body = init?.body ? JSON.parse(init.body) : undefined;
  if (url === "/api/health") return reply({ version: "t", whisper: { available: false } });
  if (url === "/api/revs") return reply(server.revs);
  if (url === "/api/state") return reply(server.docs);
  if (url === "/api/tasks/sync") {
    const changes = body.changes as Task[];
    if (changes.length) server.taskPuts.push(changes);
    if (!changes.length && !server.docs.tasks) return reply({ rev: null, tasks: null });
    if (changes.length || body.deleted.length) {
      const m = new Map(((server.docs.tasks ?? []) as Task[]).map((t) => [t.id, t]));
      changes.forEach((t) => m.set(t.id, t));
      body.deleted.forEach((d: { id: string }) => m.delete(d.id));
      put("tasks", [...m.values()].sort((a, b) => a.rank! - b.rank!));
    }
    return reply({ rev: server.revs.tasks, tasks: server.docs.tasks });
  }
  const key = /^\/api\/state\/(\w+)$/.exec(url)![1];
  if (init?.method === "PUT") return reply({ ok: true, rev: put(key, body) });
  return reply(server.docs[key]);
}

const task = (id: string, x: Partial<Task> = {}): Task => ({ id, title: id, status: "next", createdAt: "2026-12-01T00:00:00.000Z", source: "user", ...x });
const settle = () => new Promise((r) => setTimeout(r, 250));

describe("sync with the backend", () => {
  beforeEach(() => {
    store._resetMemory();
    localStorage.clear();
    Object.assign(server, { down: false, docs: {}, revs: {}, taskPuts: [] });
    put("tasks", [task("theirs", { rank: 0 })]);
    put("settings", { displayName: "CQ", theme: "dark" });
    vi.stubGlobal("fetch", vi.fn(fakeFetch));
  });
  afterEach(() => { vi.unstubAllGlobals(); store.setRemote(null); });

  it("a new device takes the stored list and never sends its sample tasks", async () => {
    expect((await connectBackend()).ok).toBe(true);
    expect(store.get("tasks").map((t) => t.id)).toEqual(["theirs"]);
    expect(server.taskPuts).toEqual([]);
    expect(store.get("settings").theme).toBe("dark");
  });

  it("sends only what changed", async () => {
    await connectBackend();
    store.set("tasks", (ts) => [task("mine"), ...ts]);
    await settle();
    expect(server.taskPuts.map((p) => p.map((t) => t.id))).toEqual([["mine"]]);
    expect((server.docs.tasks as Task[]).map((t) => t.id)).toEqual(["mine", "theirs"]);
  });

  it("keeps offline edits through a reconnect, beside what others changed", async () => {
    await connectBackend();
    server.down = true;
    await refresh();
    store.set("tasks", (ts) => [task("offline"), ...ts]);
    store.set("settings", (s) => ({ ...s, top3: { date: "2026-12-15", items: ["rounds"] } }));
    // Meanwhile, on the desktop:
    put("tasks", [...(server.docs.tasks as Task[]), task("desktop", { rank: 1 })]);
    put("settings", { displayName: "Christian", theme: "dark" });
    server.down = false;
    await refresh();
    await settle();
    expect(store.get("tasks").map((t) => t.id)).toEqual(["offline", "theirs", "desktop"]);
    expect(server.docs.settings).toMatchObject({ displayName: "Christian", top3: { items: ["rounds"] } });
    expect(store.unsaved()).toEqual({});
  });

  it("picks up changes from another device while open", async () => {
    await connectBackend();
    put("settings", { displayName: "CQ", theme: "light" });
    put("tasks", [task("theirs", { rank: 0, status: "done" })]);
    await refresh();
    expect(store.get("settings").theme).toBe("light");
    expect(store.get("tasks")[0].status).toBe("done");
  });
});
