// Optional connection to the CQ OS FastAPI backend.
// The frontend is fully usable without it (static demo, offline). When the backend
// is reachable, collections are written through to SQLite and local Whisper voice
// recognition becomes available.
//
// Several devices (desktop, phone) can be open at once, so nothing here overwrites blindly:
// tasks sync one by one (core/taskMerge.ts), other collections keep the version they started
// from until the backend has the change, and each device checks for others' changes while it
// is on screen. Changes made offline are kept on the device and sent on reconnecting.
import { useEffect, useState } from "react";
import { store, type Key } from "./store";
import { scopedKey } from "./profiles";
import { merge3, outboxSize, overlayOutbox, settleOutbox } from "./taskMerge";
import type { ProjectGroup, Task } from "./types";

export interface BackendStatus {
  ok: boolean;
  checked: boolean;
  whisper: boolean;
  whisperModel?: string;
  version?: string;
}

let status: BackendStatus = { ok: false, checked: false, whisper: false };
const listeners = new Set<(s: BackendStatus) => void>();

export function apiBase(): string {
  const configured = store.get("settings").backendUrl?.trim();
  return configured ? configured.replace(/\/$/, "") : "";
}

function setStatus(s: BackendStatus) {
  status = s;
  listeners.forEach((l) => l(s));
}

const SYNCED: Key[] = ["apps", "categories", "projects", "projectGroups", "ideas", "habits", "settings", "notes", "manuscripts", "infra", "reading", "books", "profiles"];
const POLL_MS = 20_000;

/** Groups were browser-only before they synced, so merge them by id instead of letting the server copy replace them. */
export function mergeGroups<T extends { id: string } = ProjectGroup>(local: T[], remote: T[]): T[] {
  const byId = new Map(local.map((g) => [g.id, g]));
  remote.forEach((g) => byId.set(g.id, g));
  return [...byId.values()];
}

/** The backend can't be reached (as opposed to a request it refused). */
class Offline extends Error {}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    res = await fetch(`${apiBase()}${path}`, { ...init, signal: ctrl.signal });
    if (res.status >= 500) throw new Offline(); // also what a proxy answers while the backend is down
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return (await res.json()) as T;
  } catch (e) {
    throw e instanceof TypeError || (e as Error).name === "AbortError" ? new Offline() : e;
  } finally { clearTimeout(timer); }
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function goOffline() { if (status.ok || !status.checked) setStatus({ ok: false, checked: true, whisper: false }); }
function failed(e: unknown) { if (e instanceof Offline) goOffline(); else console.warn("CQ OS sync:", e); }

// ---- Tasks ---------------------------------------------------------------

let tasksRev: string | null = null;
let taskSync: Promise<void> | null = null;
let taskTimer: ReturnType<typeof setTimeout> | undefined;

type SyncReply = { rev: string | null; tasks?: Task[] | null; unchanged?: boolean };

async function runTaskSync(): Promise<void> {
  const key = scopedKey("tasks", store.profile);
  const send = (changes: Task[], deleted: { id: string; at: string }[]) => api<SyncReply>("/api/tasks/sync", json("POST", { key, changes, deleted, rev: tasksRev }));
  // First contact: an empty backend starts with this device's whole list, not just its latest edits.
  let seed = tasksRev === null && (await send([], [])).tasks === null;
  for (;;) {
    const sent = store.outbox();
    const changes = seed ? store.get("tasks").map((t) => ({ ...t, updatedAt: t.updatedAt ?? t.createdAt })) : Object.values(sent.changed);
    const r = await send(changes, Object.entries(sent.removed).map(([id, at]) => ({ id, at })));
    seed = false;
    const rest = settleOutbox(store.outbox(), sent);
    store.setOutbox(rest);
    tasksRev = r.rev;
    if (r.tasks) {
      const next = overlayOutbox(r.tasks, rest);
      if (JSON.stringify(next) !== JSON.stringify(store.get("tasks"))) store.hydrate("tasks", next);
    }
    if (!outboxSize(rest)) return;
  }
}

/** Send this device's task changes and take in the others'. Calls while one is running share it. */
export function syncTasks(): Promise<void> {
  taskSync ??= runTaskSync().finally(() => { taskSync = null; });
  return taskSync;
}

// ---- Other collections ---------------------------------------------------

const revs: Record<string, string> = {};
const edits: Partial<Record<Key, number>> = {};
const pushing = new Set<Key>();

async function push(k: Key): Promise<void> {
  if (pushing.has(k)) return; // the loop below picks up newer edits
  pushing.add(k);
  try {
    for (;;) {
      const n = edits[k];
      const rk = scopedKey(k, store.profile);
      const { rev } = await api<{ rev?: string }>(`/api/state/${rk}`, json("PUT", store.get(k)));
      if (rev) revs[rk] = rev;
      if (edits[k] !== n) continue;
      const u = store.unsaved();
      if (k in u) { delete u[k]; store.setUnsaved(u); }
      return;
    }
  } finally { pushing.delete(k); }
}

function onLocalChange(k: Key, prev: unknown) {
  if (k === "tasks") {
    if (!status.ok) return;
    clearTimeout(taskTimer);
    taskTimer = setTimeout(() => { void syncTasks().catch(failed); }, 150);
    return;
  }
  if (!SYNCED.includes(k)) return;
  edits[k] = (edits[k] ?? 0) + 1;
  const u = store.unsaved();
  if (!(k in u)) { u[k] = prev ?? null; store.setUnsaved(u); }
  if (status.ok) void push(k).catch(failed);
}

async function pullCollections(first: boolean): Promise<void> {
  const remoteRevs = await api<Record<string, string>>("/api/revs");
  const all = first ? await api<Record<string, unknown>>("/api/state") : null;
  for (const k of SYNCED) {
    const rk = scopedKey(k, store.profile);
    if (pushing.has(k)) continue;
    const unsaved = store.unsaved();
    if (!remoteRevs[rk]) { await push(k); continue; } // nothing stored yet: seed it
    if (!(k in unsaved) && revs[rk] === remoteRevs[rk]) continue;
    const n = edits[k];
    const remote = all ? all[rk] : await api<unknown>(`/api/state/${rk}`);
    if (edits[k] !== n || pushing.has(k)) continue; // edited while loading: next round
    if (k in unsaved) {
      store.hydrate(k, merge3(unsaved[k], store.get(k), remote) as never);
      await push(k);
      continue;
    }
    revs[rk] = remoteRevs[rk];
    if (remote !== undefined && remote !== null && JSON.stringify(remote) !== JSON.stringify(store.get(k))) store.hydrate(k, remote as never);
  }
}

/** Groups and ideas written before changes were tracked: merged in once per browser and person. */
async function adoptOldRecords() {
  const flag = `cqos.adopted.${store.profile}`;
  try { if (localStorage.getItem(flag)) return; } catch { return; }
  for (const k of ["projectGroups", "ideas"] as const) {
    const local = store.get(k) as { id: string }[];
    if (!local.length) continue;
    const remote = (await api<Record<string, unknown>>("/api/state"))[scopedKey(k, store.profile)];
    if (!Array.isArray(remote)) continue;
    const merged = mergeGroups(local, remote as { id: string }[]);
    if (merged.length !== remote.length) { store.hydrate(k, merged as never); await push(k); }
  }
  localStorage.setItem(flag, "1");
}

// ---- Connection ----------------------------------------------------------

let connecting: Promise<BackendStatus> | null = null;

async function connect(): Promise<BackendStatus> {
  if (__CQ_DEMO__ && !apiBase()) {
    setStatus({ ok: false, checked: true, whisper: false });
    return status;
  }
  store.setRemote(onLocalChange);
  try {
    const h = await api<{ version: string; whisper: { available: boolean; model?: string } }>("/api/health");
    await adoptOldRecords();
    await pullCollections(true);
    await syncTasks();
    setStatus({ ok: true, checked: true, whisper: h.whisper.available, whisperModel: h.whisper.model, version: h.version });
    // Anything typed while connecting.
    if (outboxSize(store.outbox())) void syncTasks().catch(failed);
    (Object.keys(store.unsaved()) as Key[]).forEach((k) => { void push(k).catch(failed); });
  } catch (e) {
    if (!(e instanceof Offline)) console.warn("CQ OS sync:", e);
    setStatus({ ok: false, checked: true, whisper: false });
  }
  return status;
}

export function connectBackend(): Promise<BackendStatus> {
  connecting ??= connect().finally(() => { connecting = null; });
  return connecting;
}

let refreshing = false;
/** Reconnect if needed, otherwise pick up what other devices changed. */
export async function refresh(): Promise<void> {
  if (refreshing || connecting) return;
  refreshing = true;
  try {
    if (!status.ok) { await connectBackend(); return; }
    await Promise.all([syncTasks(), pullCollections(false)]);
  } catch (e) { failed(e); } finally { refreshing = false; }
}

/** Connect, then stay in step while the app is on screen (a phone reopens the app rather than reloading it). */
export function startSync(): void {
  void connectBackend();
  if (__CQ_DEMO__ && !apiBase()) return;
  const now = () => { if (document.visibilityState === "visible") void refresh(); };
  document.addEventListener("visibilitychange", now);
  window.addEventListener("online", now);
  window.addEventListener("focus", now);
  window.setInterval(now, POLL_MS);
}

export async function checkAppHealth(url: string): Promise<"up" | "down" | "unknown"> {
  if (!status.ok || !url.startsWith("http")) return "unknown";
  try {
    const res = await fetch(`${apiBase()}/api/health/app?url=${encodeURIComponent(url)}`);
    const data = (await res.json()) as { status: "up" | "down" };
    return data.status;
  } catch { return "unknown"; }
}

export function useBackend(): BackendStatus {
  const [s, set] = useState(status);
  useEffect(() => {
    listeners.add(set);
    return () => { listeners.delete(set); };
  }, []);
  return s;
}

/** Task changes waiting on this device for the backend. */
export function waitingChanges(): number { return outboxSize(store.outbox()); }
