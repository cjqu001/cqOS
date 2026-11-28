// Habit Tracker adapter (read and log).
// The user's own Habit Tracker stays the source of truth. When the CQ OS backend
// is running and the "habits" launcher tile has a URL, the dashboard reads recent
// days through GET /api/integrations/habits (the backend calls the tracker, which
// sends no CORS headers). Nothing is copied into CQ OS storage; the feed lives in
// memory only. Without the backend (public demo, offline) the mock habits are used
// and labelled as mock.
import { useEffect, useSyncExternalStore } from "react";
import { apiBase, useBackend } from "./backend";
import { store, useCollection } from "./store";
import type { Habit } from "./types";

export type HabitFeedState = "mock" | "loading" | "live" | "unavailable";

export interface LiveHabitRecord {
  id: string;
  trackerId: number;
  name: string;
  unit: string;
  target: number;
  inputType: string;
  color: string;
  values: Record<string, number>;
  missed: Record<string, boolean>;
}

export interface HabitFeed {
  state: HabitFeedState;
  habits: Habit[];
  fetchedAt?: string;
  error?: string;
  /** Which tracker profile the live data belongs to. */
  profile?: string;
}

const DAYS = 28;
const REFRESH_MS = 5 * 60 * 1000;

/** A day counts as done when something above zero was logged and it wasn't marked missed. */
export function liveToHabits(records: LiveHabitRecord[]): Habit[] {
  return records.map((r) => {
    const log: Record<string, boolean> = {};
    for (const [d, v] of Object.entries(r.values)) if (v > 0 && !r.missed[d]) log[d] = true;
    return {
      id: r.id, name: r.name, icon: r.inputType === "check" ? "CheckSquare" : "Activity", log,
      targetPerWeek: 7, source: "live", values: r.values, missed: r.missed, unit: r.unit,
      color: r.color, inputType: r.inputType, trackerId: r.trackerId,
    };
  });
}

/** What a live cell should show: a number for counted habits, ✓ for checkboxes, – for missed. */
export function cellLabel(h: Habit, day: string): { text: string; tone: "on" | "zero" | "missed" | "empty" } {
  if (h.missed?.[day]) return { text: "–", tone: "missed" };
  const v = h.values?.[day];
  if (v === undefined) return { text: "", tone: "empty" };
  if (v <= 0) return { text: "0", tone: "zero" };
  if (h.inputType === "check" || v === 1) return { text: "✓", tone: "on" };
  return { text: v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v), tone: "on" };
}

// --- tiny external store so every widget shares one fetch -----------------------
let feed: { state: Exclude<HabitFeedState, "mock">; records: LiveHabitRecord[]; profile: string; fetchedAt?: string; error?: string } | null = null;
let inflight: Promise<void> | null = null;
let inflightProfile = "";
let lastKey = "";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** The Habit Tracker profile to read (Settings → Integrations); CQ by default. */
export const habitProfile = (raw?: string) => raw?.trim() || "CQ";

export async function refreshHabitFeed(): Promise<void> {
  const profile = habitProfile(store.get("settings").habitProfile);
  if (inflight && inflightProfile === profile) return inflight;
  if (inflight) await inflight.catch(() => undefined);
  if (inflight) return refreshHabitFeed();
  inflightProfile = profile;
  if (!feed || feed.profile !== profile) { feed = { state: "loading", records: [], profile }; emit(); }
  inflight = (async () => {
    try {
      const res = await fetch(`${apiBase()}/api/integrations/habits?days=${DAYS}&profile=${encodeURIComponent(profile)}`);
      const body = (await res.json()) as { source: string; habits: LiveHabitRecord[]; error?: string };
      feed = res.ok && body.source === "live"
        ? { state: "live", records: body.habits, profile, fetchedAt: new Date().toISOString() }
        : { state: "unavailable", records: [], profile, error: body.source === "unconfigured" ? "No Habit Tracker URL set" : "Habit Tracker didn’t respond" };
    } catch {
      feed = { state: "unavailable", records: [], profile, error: "CQ OS backend unreachable" };
    } finally {
      inflight = null;
      emit();
    }
  })();
  return inflight;
}

const cache = new WeakMap<LiveHabitRecord[], Habit[]>();
function converted(records: LiveHabitRecord[]): Habit[] {
  let out = cache.get(records);
  if (!out) { out = liveToHabits(records); cache.set(records, out); }
  return out;
}

function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
const snapshot = () => feed;

/** Habits for the dashboard: live from the Habit Tracker when possible, mock otherwise. */
export function useHabitFeed(): HabitFeed {
  const backend = useBackend();
  const [apps] = useCollection("apps");
  const [mock] = useCollection("habits");
  const [settings] = useCollection("settings");
  const profile = habitProfile(settings.habitProfile);
  const url = apps.find((a) => a.id === "habits")?.url?.trim() ?? "";
  const enabled = backend.ok && !!url;
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);

  useEffect(() => {
    if (!enabled) return;
    const key = `${apiBase()}|${url}|${profile}`;
    if (key !== lastKey || !feed || feed.state === "unavailable") { lastKey = key; void refreshHabitFeed(); }
    const t = setInterval(() => void refreshHabitFeed(), REFRESH_MS);
    const onFocus = () => { if (feed?.fetchedAt && Date.now() - Date.parse(feed.fetchedAt) > 60_000) void refreshHabitFeed(); };
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [enabled, url, profile]);

  if (!enabled || !current) return { state: "mock", habits: mock };
  if (current.profile !== profile) return { state: "loading", habits: [], profile };
  if (current.state === "live") return { state: "live", habits: converted(current.records), fetchedAt: current.fetchedAt, profile };
  if (current.state === "loading") return { state: "loading", habits: [], profile };
  return { state: "unavailable", habits: mock, error: current.error, profile };
}

// --- writing: log / miss / clear one day ------------------------------------------
export type HabitEdit = { value: number } | { missed: true } | { clear: true };

export function applyEdit(r: LiveHabitRecord, day: string, edit: HabitEdit): LiveHabitRecord {
  const values = { ...r.values };
  const missed = { ...r.missed };
  delete values[day];
  delete missed[day];
  if ("value" in edit) values[day] = edit.value;
  if ("missed" in edit) { values[day] = 0; missed[day] = true; }
  return { ...r, values, missed };
}

/** Sends one edit to the tracker. The dashboard updates at once and rolls back on failure. */
export async function logHabit(trackerId: number, day: string, edit: HabitEdit): Promise<{ ok: boolean; error?: string }> {
  const before = feed;
  if (feed?.state === "live") {
    feed = { ...feed, records: feed.records.map((r) => (r.trackerId === trackerId ? applyEdit(r, day, edit) : r)) };
    emit();
  }
  try {
    const res = await fetch(`${apiBase()}/api/integrations/habits/day`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ habitId: trackerId, date: day, ...edit }),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; detail?: string };
    if (!res.ok || body.ok === false) throw new Error(body.error ?? body.detail ?? `HTTP ${res.status}`);
    return { ok: true };
  } catch (e) {
    feed = before;
    emit();
    return { ok: false, error: e instanceof Error ? e.message : "Habit Tracker unreachable" };
  }
}

/** Checkbox habits cycle like the tracker's own grid: blank → ✓ → missed → blank. */
export function nextCheckEdit(h: Habit, day: string): HabitEdit {
  if (h.missed?.[day]) return { clear: true };
  if ((h.values?.[day] ?? 0) > 0) return { missed: true };
  return { value: 1 };
}

/** “+5”: the day's current total plus n (a missed day starts from zero). Sent as a replacing /api/day write. */
export function addToDay(h: Habit, day: string, n: number): HabitEdit {
  const base = h.missed?.[day] ? 0 : h.values?.[day] ?? 0;
  return { value: Math.round((base + n) * 100) / 100 };
}

/** The live habits currently loaded (for voice commands). Empty when not connected. */
export function liveHabits(): Habit[] {
  return feed?.state === "live" ? converted(feed.records) : [];
}
