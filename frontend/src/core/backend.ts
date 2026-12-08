// Optional connection to the CQ OS FastAPI backend.
// The frontend is fully usable without it (static demo, offline). When the backend
// is reachable, collections are written through to SQLite and local Whisper voice
// recognition becomes available.
import { useEffect, useState } from "react";
import { store, type Key } from "./store";
import type { ProjectGroup } from "./types";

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

const SYNCED: Key[] = ["apps", "categories", "tasks", "projects", "projectGroups", "ideas", "habits", "settings", "notes", "manuscripts", "infra"];

/** Groups were browser-only before they synced, so merge them by id instead of letting the server copy replace them. */
export function mergeGroups<T extends { id: string } = ProjectGroup>(local: T[], remote: T[]): T[] {
  const byId = new Map(local.map((g) => [g.id, g]));
  remote.forEach((g) => byId.set(g.id, g));
  return [...byId.values()];
}

export async function connectBackend(): Promise<BackendStatus> {
  if (__CQ_DEMO__ && !apiBase()) {
    setStatus({ ok: false, checked: true, whisper: false });
    return status;
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(`${apiBase()}/api/health`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error();
    const h = (await res.json()) as { version: string; whisper: { available: boolean; model?: string } };
    // Hydrate from the backend: server copy wins if it exists, otherwise seed it.
    const stateRes = await fetch(`${apiBase()}/api/state`);
    const remote = (await stateRes.json()) as Record<string, unknown>;
    for (const k of SYNCED) {
      // Groups and ideas made while offline are merged in by id, not overwritten.
      if ((k === "projectGroups" || k === "ideas") && Array.isArray(remote[k])) {
        const remoteGroups = remote[k] as { id: string }[];
        const merged = mergeGroups(store.get(k) as { id: string }[], remoteGroups);
        store.hydrate(k, merged as never);
        if (merged.length !== remoteGroups.length) await saveRemote(k, merged);
      } else if (remote[k] !== undefined && remote[k] !== null) store.hydrate(k, remote[k] as never);
      else await saveRemote(k, store.get(k));
    }
    store.setRemote((k, v) => { if (SYNCED.includes(k)) void saveRemote(k, v); });
    setStatus({ ok: true, checked: true, whisper: h.whisper.available, whisperModel: h.whisper.model, version: h.version });
  } catch {
    store.setRemote(null);
    setStatus({ ok: false, checked: true, whisper: false });
  }
  return status;
}

async function saveRemote(key: Key, value: unknown) {
  try {
    await fetch(`${apiBase()}/api/state/${key}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(value),
    });
  } catch { /* offline: localStorage still has it */ }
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
