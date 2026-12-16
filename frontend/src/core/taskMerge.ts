// What makes tasks safe to edit on several devices: every saved change is stamped, a task's
// place in the list is a number instead of its array index, and only changed tasks are sent
// (see core/backend.ts and backend/app/tasksync.py, which merges them). Pure.
import { isoDate, parseDate } from "./dates";
import { nextOccurrence } from "./repeat";
import type { Task } from "./types";

/** Changes this device hasn't handed to the backend yet. Full copies, so they survive a closed tab. */
export interface Outbox { changed: Record<string, Task>; removed: Record<string, string> }
export const emptyOutbox = (): Outbox => ({ changed: {}, removed: {} });
export const outboxSize = (o: Outbox) => Object.keys(o.changed).length + Object.keys(o.removed).length;

/** Number tasks that have no rank yet, keeping the list's order. Same result as fill_ranks in the backend. */
export function fillRanks(tasks: Task[]): Task[] {
  if (tasks.every((t) => t.rank !== undefined)) return tasks;
  const out = [...tasks];
  for (let i = 0; i < out.length; i++) {
    if (out[i].rank !== undefined) continue;
    let j = i;
    while (j < out.length && out[j].rank === undefined) j++;
    const before = out[i - 1]?.rank, after = out[j]?.rank, n = j - i;
    for (let k = 0; k < n; k++) {
      const rank = before === undefined ? (after === undefined ? k : after - (n - k))
        : after === undefined ? before + k + 1 : before + ((after - before) * (k + 1)) / (n + 1);
      out[i + k] = { ...out[i + k], rank };
    }
    i = j;
  }
  return out;
}

/** Indexes of a longest run of rising ranks: those tasks stay put, so moving one task changes one rank. */
function keepers(ranks: (number | undefined)[]): Set<number> {
  const tails: number[] = [], prev: number[] = [];
  ranks.forEach((r, i) => {
    if (r === undefined) return;
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ranks[tails[mid]]! < r) lo = mid + 1; else hi = mid; }
    prev[i] = lo > 0 ? tails[lo - 1] : -1;
    tails[lo] = i;
  });
  const out = new Set<number>();
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) out.add(i);
  return out;
}

/** A task without its sync bookkeeping, as text, to tell whether it was edited. */
const content = (t: Task) => JSON.stringify({ ...t, updatedAt: undefined, rank: undefined, rankedAt: undefined });

/** Ticking a repeating task adds its next occurrence; unticking takes that one back if it wasn't touched. */
export function rollRepeats(prev: Task[], next: Task[], now: string): Task[] {
  const before = new Map(prev.map((t) => [t.id, t]));
  const ids = new Set(next.map((t) => t.id));
  const occurrence = (t: Task): Task | null => {
    if (!t.repeat || !t.doOn) return null;
    const today = isoDate(new Date(now));
    const date = nextOccurrence(t.repeat, t.doOn, t.doOn > today ? t.doOn : today);
    if (!date) return null;
    const shift = Math.round((parseDate(date).getTime() - parseDate(t.doOn).getTime()) / 86_400_000);
    const due = t.due ? isoDate(new Date(parseDate(t.due).setDate(parseDate(t.due).getDate() + shift))) : undefined;
    const seriesId = t.seriesId ?? t.id;
    // The id comes from the series and date, so two devices ticking the same task make one next task, not two.
    return {
      ...t, id: `${seriesId}~${date}`, seriesId, status: "next", doOn: date, createdAt: now, updatedAt: now, ...(due ? { due } : {}),
      completedAt: undefined, rank: undefined, rankedAt: undefined,
    };
  };
  const drop = new Set<string>();
  const out = next.flatMap((t) => {
    const was = before.get(t.id);
    if (!was || was.status === t.status) return [t];
    if (t.status === "done") {
      const o = occurrence(t);
      return o && !ids.has(o.id) ? [o, t] : [t];
    }
    if (was.status === "done" && t.repeat) {
      next.forEach((x) => { if (x.seriesId === (t.seriesId ?? t.id) && x.id !== t.id && x.status === "next" && x.doOn! > t.doOn! && x.updatedAt === x.createdAt) drop.add(x.id); });
    }
    return [t];
  });
  return drop.size ? out.filter((t) => !drop.has(t.id)) : out;
}

/** Stamp what changed between two versions of the list and say which tasks to send. */
export function stampTasks(prev: Task[], next: Task[], now = new Date().toISOString()): { tasks: Task[]; changed: Task[]; removed: string[] } {
  const ranked = new Map(fillRanks(prev).map((t) => [t.id, t]));
  const original = new Map(prev.map((t) => [t.id, t]));
  const rolled = rollRepeats(prev, next, now);
  const edited = new Set<string>();
  let out = rolled.map((t): Task => {
    const was = ranked.get(t.id);
    const same = !!was && (original.get(t.id) === t || content(original.get(t.id)!) === content(t));
    if (!same) edited.add(t.id);
    return { ...t, rank: was?.rank, rankedAt: was?.rankedAt, updatedAt: same ? was!.updatedAt : now };
  });
  const keep = keepers(out.map((t) => t.rank));
  const moved = new Set(out.filter((_, i) => !keep.has(i)).map((t) => t.id));
  if (moved.size) {
    out = fillRanks(out.map((t) => (moved.has(t.id) ? { ...t, rank: undefined } : t)));
    // Halving the gap many times in one spot runs out of precision: number the list afresh.
    if (out.some((t, i) => i > 0 && t.rank! <= out[i - 1].rank!)) {
      out = out.map((t, i) => { moved.add(t.id); return { ...t, rank: i }; });
    }
    out = out.map((t) => (moved.has(t.id) ? { ...t, rankedAt: now } : t));
  }
  const ids = new Set(out.map((t) => t.id));
  return {
    tasks: out.map(tidy),
    changed: out.filter((t) => edited.has(t.id) || moved.has(t.id)).map(tidy),
    removed: prev.filter((t) => !ids.has(t.id)).map((t) => t.id),
  };
}

const tidy = (t: Task): Task => {
  const c = { ...t };
  if (c.updatedAt === undefined) delete c.updatedAt;
  if (c.rankedAt === undefined) delete c.rankedAt;
  return c;
};

export function addToOutbox(box: Outbox, changed: Task[], removed: string[], now = new Date().toISOString()): Outbox {
  const next: Outbox = { changed: { ...box.changed }, removed: { ...box.removed } };
  changed.forEach((t) => { next.changed[t.id] = t; delete next.removed[t.id]; });
  removed.forEach((id) => { delete next.changed[id]; next.removed[id] = now; });
  return next;
}

/** Drop what was sent, keeping anything edited again while the request was on its way. */
export function settleOutbox(box: Outbox, sent: Outbox): Outbox {
  const same = (a: Task, b?: Task) => !!b && a.updatedAt === b.updatedAt && a.rankedAt === b.rankedAt;
  return {
    changed: Object.fromEntries(Object.entries(box.changed).filter(([id, t]) => !same(t, sent.changed[id]))),
    removed: Object.fromEntries(Object.entries(box.removed).filter(([id, at]) => sent.removed[id] !== at)),
  };
}

/** The backend's list with this device's unsent changes on top. */
export function overlayOutbox(remote: Task[], box: Outbox): Task[] {
  if (!outboxSize(box)) return remote;
  const byId = new Map(remote.map((t) => [t.id, t]));
  Object.values(box.changed).forEach((t) => byId.set(t.id, t));
  Object.keys(box.removed).forEach((id) => byId.delete(id));
  return [...byId.values()].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || (a.id < b.id ? -1 : 1));
}

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => !!v && typeof v === "object" && !Array.isArray(v);
const isIdList = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.every((x) => isDict(x) && typeof x.id === "string");
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Three-way merge for the other synced documents (projects, settings, notes…): `base` is what this
 * device last shared, `local` its unsent version, `remote` the backend's. Records (or setting names)
 * changed here win; everything else comes from the backend.
 */
export function merge3(base: unknown, local: unknown, remote: unknown): unknown {
  if (remote === undefined || remote === null) return local;
  if (isIdList(local) && isIdList(remote)) {
    const b = new Map((isIdList(base) ? base : []).map((x) => [x.id, x]));
    const l = new Map(local.map((x) => [x.id, x]));
    const r = new Set(remote.map((x) => x.id));
    const changed = (id: string) => l.has(id) && !eq(l.get(id), b.get(id));
    const kept = remote.filter((x) => l.has(x.id) || !b.has(x.id)).map((x) => (changed(x.id) ? l.get(x.id)! : x));
    return [...local.filter((x) => !r.has(x.id) && changed(x.id)), ...kept];
  }
  if (isDict(local) && isDict(remote)) {
    const b = isDict(base) ? base : {};
    const out: Dict = { ...remote };
    new Set([...Object.keys(b), ...Object.keys(local)]).forEach((k) => {
      if (eq(b[k], local[k])) return;
      if (local[k] === undefined) delete out[k]; else out[k] = local[k];
    });
    return out;
  }
  return local;
}
