// Reading list: references (URL + title) to things to read later. Chrome's own
// Reading List is the main source: the backend reads it from the local Chrome
// profile and CQ OS merges it in on start, while the page is open, and on demand.
// Read/archived state is CQ OS's own; Chrome stays the source of the entries.
import { apiBase } from "./backend";
import { store } from "./store";
import { OWNER_ID } from "./profiles";

export interface ReadingItem {
  id: string;
  url: string;
  title: string;
  /** When it was saved, unix ms. */
  added: number;
  read: boolean;
  /** When it was marked read in CQ OS, unix ms (lets the Projects panel keep today's reads, struck through, for undo). */
  readAt?: number;
  archived?: boolean;
  source: "chrome" | "manual";
  /** Chrome profile name, for entries imported from Chrome. */
  profile?: string;
  /** No longer in Chrome's list (removed or read there and cleared). Kept here until archived. */
  goneFromChrome?: boolean;
}

export interface ChromeReadingItem { url: string; title: string; added: number; read: boolean; profile: string }
export interface ChromeReadingResponse { ok: boolean; error?: string; items: ChromeReadingItem[]; profiles: { folder: string; name: string; count: number }[] }

export interface ReadingMeta { lastSync?: string; lastError?: string; profiles?: ChromeReadingResponse["profiles"] }

export const readingId = (url: string) => `rl:${url}`;

export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

/**
 * Merge a Chrome import into the list (pure). New URLs are added; existing ones get
 * Chrome's title, and "read" once either side says read. Chrome entries that
 * disappeared are flagged, not deleted, so nothing vanishes without the user's say.
 * Links in `elsewhere` (e.g. already on the Books shelf) are left out and removed, so they live in one place.
 */
export function mergeChromeItems(existing: ReadingItem[], incoming: ChromeReadingItem[], elsewhere: ReadonlySet<string> = new Set()): { items: ReadingItem[]; added: number } {
  existing = existing.filter((i) => !elsewhere.has(i.url));
  incoming = incoming.filter((i) => !elsewhere.has(i.url));
  const byUrl = new Map(incoming.map((i) => [i.url, i]));
  const seen = new Set<string>();
  let added = 0;
  const items = existing.map((it) => {
    const c = byUrl.get(it.url);
    if (c) {
      seen.add(c.url);
      return { ...it, title: c.title || it.title, read: it.read || c.read, profile: c.profile, goneFromChrome: undefined };
    }
    return it.source === "chrome" && !it.goneFromChrome ? { ...it, goneFromChrome: true } : it;
  });
  for (const c of incoming) {
    if (seen.has(c.url) || items.some((i) => i.url === c.url)) continue;
    items.push({ id: readingId(c.url), url: c.url, title: c.title || c.url, added: c.added || Date.now(), read: c.read, source: "chrome", profile: c.profile });
    added++;
  }
  items.sort((a, b) => b.added - a.added);
  return { items, added };
}

export type ReadingFilter = "unread" | "read" | "all" | "archived";

export function filterReading(items: ReadingItem[], filter: ReadingFilter, query: string): ReadingItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((i) =>
    (filter === "archived" ? !!i.archived : !i.archived && (filter === "all" || (filter === "read" ? i.read : !i.read)))
    && (!q || i.title.toLowerCase().includes(q) || i.url.toLowerCase().includes(q)));
}

/** Mark read or unread, stamping when. */
export function setRead(item: ReadingItem, read: boolean, now = Date.now()): ReadingItem {
  return { ...item, read, readAt: read ? now : undefined };
}

/** The Projects page panel: unread newest first, then anything read today (struck through, one click to undo). */
export function readingPanelItems(items: ReadingItem[], query: string, now = new Date()): { unread: ReadingItem[]; readToday: ReadingItem[] } {
  const live = filterReading(items, "all", query);
  const sameDay = (ms: number) => new Date(ms).toDateString() === now.toDateString();
  return {
    unread: live.filter((i) => !i.read).sort((a, b) => b.added - a.added),
    readToday: live.filter((i) => i.read && !!i.readAt && sameDay(i.readAt)).sort((a, b) => (b.readAt ?? 0) - (a.readAt ?? 0)),
  };
}

/** A link typed by hand: adds https:// when missing, refuses non-URLs and duplicates. */
export function newReadingItem(input: string, existing: ReadingItem[], now = Date.now()): { item?: ReadingItem; error?: string } {
  let url = input.trim();
  if (!url) return {};
  if (!/^[a-z]+:\/\//i.test(url)) url = `https://${url}`;
  try { new URL(url); } catch { return { error: "That doesn't look like a web address." }; }
  if (existing.some((i) => i.url === url)) return { error: "Already on your list." };
  return { item: { id: readingId(url), url, title: hostOf(url), added: now, read: false, source: "manual" } };
}

let inFlight: Promise<{ ok: boolean; added: number; error?: string }> | null = null;

/** Chrome profiles to import for a CQ OS profile; null means all of them (the first profile's default). */
export function chromeProfilesFor(chosen: string[] | undefined, profile: string): string[] | null {
  if (chosen) return chosen;
  return profile === OWNER_ID ? null : [];
}

/** Pull Chrome's reading list through the backend and merge it. Safe to call often. */
export function syncChromeReading(): Promise<{ ok: boolean; added: number; error?: string }> {
  inFlight ??= (async () => {
    try {
      const res = await fetch(`${apiBase()}/api/chrome/reading-list`);
      const json = (res.headers.get("content-type") ?? "").includes("json");
      if (!res.ok || !json) throw new Error(res.status === 404 || !json ? "The running backend predates the Chrome import. Restart it to pick it up." : `Backend answered ${res.status}.`);
      const data = (await res.json()) as ChromeReadingResponse;
      if (!data.ok) {
        store.set("readingMeta", (m) => ({ ...m, lastError: data.error ?? "Chrome's reading list couldn't be read." }));
        return { ok: false, added: 0, error: data.error };
      }
      // Anything on the Books shelf stays there and out of the Reading List.
      // Each CQ OS profile reads only its own Chrome profiles, so two people's links don't mix.
      const own = chromeProfilesFor(store.get("settings").readingChromeProfiles, store.profile);
      const items = own ? data.items.filter((i) => own.includes(i.profile)) : data.items;
      const r = mergeChromeItems(store.get("reading"), items, new Set(store.get("books").map((b) => b.url)));
      store.set("reading", r.items);
      store.set("readingMeta", { lastSync: new Date().toISOString(), profiles: data.profiles });
      return { ok: true, added: r.added };
    } catch (e) {
      const error = e instanceof Error && e.message && !e.message.startsWith("Failed to fetch") ? e.message : "The CQ OS backend isn't running, so Chrome can't be read.";
      store.set("readingMeta", (m) => ({ ...m, lastError: error }));
      return { ok: false, added: 0, error };
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
