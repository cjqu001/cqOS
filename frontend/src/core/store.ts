// Minimal persistent store. Each collection is a JSON document saved through a
// replaceable StorageAdapter: localStorage always (works offline and in the
// static demo) and, when the FastAPI backend is reachable, write-through to it.
import { useSyncExternalStore } from "react";
import { DEFAULT_APPS, DEFAULT_CATEGORIES } from "../data/apps";
import * as seed from "../data/seed";
import { SEED_INFRA } from "../data/infrastructure";
import type { Infra } from "./infra";
import type {
  AppEntry, BlogPost, CalendarEvent, Category, Collaborator, Email, FileItem, Habit, Idea, Manuscript, Note, Project, ProjectGroup,
  Reference, Repo, Settings, Task, VoiceLogEntry,
} from "./types";

export interface Collections {
  apps: AppEntry[];
  categories: Category[];
  habits: Habit[];
  tasks: Task[];
  projects: Project[];
  projectGroups: ProjectGroup[];
  ideas: Idea[];
  collaborators: Collaborator[];
  events: CalendarEvent[];
  emails: Email[];
  notes: Note[];
  references: Reference[];
  manuscripts: Manuscript[];
  files: FileItem[];
  repos: Repo[];
  posts: BlogPost[];
  settings: Settings;
  voiceLog: VoiceLogEntry[];
  infra: Infra;
  recent: string[]; // recently visited routes
}

export type Key = keyof Collections;

export const DEFAULT_SETTINGS: Settings = {
  displayName: "CQ",
  theme: "system",
  density: "compact",
  sidebarCollapsed: false,
  contextPanel: true,
  voiceEngine: "auto",
  voiceFeedback: false,
  backendUrl: "",
  weekStartsMonday: true,
};

const seeds: { [K in Key]: () => Collections[K] } = {
  apps: () => structuredClone(DEFAULT_APPS),
  categories: () => structuredClone(DEFAULT_CATEGORIES),
  habits: seed.seedHabits,
  tasks: seed.seedTasks,
  projects: seed.seedProjects,
  projectGroups: () => [],
  ideas: () => [],
  collaborators: seed.seedCollaborators,
  events: seed.seedEvents,
  emails: seed.seedEmails,
  notes: seed.seedNotes,
  references: seed.seedReferences,
  manuscripts: seed.seedManuscripts,
  files: seed.seedFiles,
  repos: seed.seedRepos,
  posts: seed.seedPosts,
  settings: () => ({ ...DEFAULT_SETTINGS }),
  voiceLog: () => [],
  infra: () => structuredClone(SEED_INFRA),
  recent: () => [],
};

// Collections that hold *mock integration* data are regenerated on each load in the
// demo so dates stay relative to today; user-owned data (apps, tasks…) persists.
export const SCHEMA_VERSION = 1;
const PREFIX = `cqos.v${SCHEMA_VERSION}.`;

export interface StorageAdapter {
  name: string;
  load(key: string): unknown | undefined;
  save(key: string, value: unknown): void;
  clear(): void;
}

export class LocalStorageAdapter implements StorageAdapter {
  name = "localStorage";
  private mem = new Map<string, string>();
  private get ls(): Storage | null {
    try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; }
  }
  load(key: string) {
    try {
      const raw = this.ls?.getItem(PREFIX + key) ?? this.mem.get(key);
      return raw ? JSON.parse(raw) : undefined;
    } catch { return undefined; }
  }
  save(key: string, value: unknown) {
    const raw = JSON.stringify(value);
    this.mem.set(key, raw);
    try { this.ls?.setItem(PREFIX + key, raw); } catch { /* quota / private mode */ }
  }
  clear() {
    this.mem.clear();
    try {
      const ls = this.ls;
      if (!ls) return;
      Object.keys(ls).filter((k) => k.startsWith(PREFIX)).forEach((k) => ls.removeItem(k));
    } catch { /* ignore */ }
  }
}

type Listener = () => void;

class Store {
  private data: Partial<Collections> = {};
  private listeners = new Map<Key, Set<Listener>>();
  private adapter: StorageAdapter = new LocalStorageAdapter();
  private remote: ((key: Key, value: unknown) => void) | null = null;

  get<K extends Key>(key: K): Collections[K] {
    if (!(key in this.data)) {
      const stored = this.adapter.load(key) as Collections[K] | undefined;
      this.data[key] = stored ?? seeds[key]();
      if (key === "settings") this.data[key] = { ...DEFAULT_SETTINGS, ...(this.data[key] as Settings) } as Collections[K];
    }
    return this.data[key] as Collections[K];
  }

  set<K extends Key>(key: K, value: Collections[K] | ((prev: Collections[K]) => Collections[K])) {
    const next = typeof value === "function" ? (value as (p: Collections[K]) => Collections[K])(this.get(key)) : value;
    this.data[key] = next;
    this.adapter.save(key, next);
    this.remote?.(key, next);
    this.listeners.get(key)?.forEach((l) => l());
  }

  subscribe(key: Key, l: Listener) {
    if (!this.listeners.has(key)) this.listeners.set(key, new Set());
    this.listeners.get(key)!.add(l);
    return () => { this.listeners.get(key)!.delete(l); };
  }

  /** Replace from an external source (backend hydrate) without echoing back. */
  hydrate<K extends Key>(key: K, value: Collections[K]) {
    this.data[key] = value;
    this.adapter.save(key, value);
    this.listeners.get(key)?.forEach((l) => l());
  }

  setRemote(fn: ((key: Key, value: unknown) => void) | null) { this.remote = fn; }

  reset(keys?: Key[]) {
    const ks = keys ?? (Object.keys(seeds) as Key[]);
    ks.forEach((k) => this.set(k, seeds[k]() as never));
  }

  /** For tests. */
  _resetMemory() { this.data = {}; this.adapter.clear(); }

  export(): Partial<Collections> {
    const out: Partial<Collections> = {};
    (Object.keys(seeds) as Key[]).forEach((k) => { (out as Record<string, unknown>)[k] = this.get(k); });
    return out;
  }
}

export const store = new Store();

export function useCollection<K extends Key>(key: K): [Collections[K], (v: Collections[K] | ((p: Collections[K]) => Collections[K])) => void] {
  const value = useSyncExternalStore(
    (l) => store.subscribe(key, l),
    () => store.get(key),
    () => store.get(key),
  );
  return [value, (v) => store.set(key, v)];
}

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [s, set] = useCollection("settings");
  return [s, (patch) => set((prev) => ({ ...prev, ...patch }))];
}
