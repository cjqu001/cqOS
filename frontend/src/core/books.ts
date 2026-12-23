// Books: a cover shelf of links to e-books (e.g. ClinicalKey through a library proxy).
// Only references are stored (title, link, shelf); the books stay where they are.
// Covers are drawn locally from the title, so the shelf works offline; an optional
// `cover` image URL is used when it loads and quietly falls back when it does not.

export type BookKind = "book" | "chapter" | "link";

/** What the library learns from use: kept on the book (or, for folder books, in NasLibrary.meta). */
export interface BookUse {
  favorite?: boolean;
  /** Times the cover was clicked to open the book. */
  openCount?: number;
  /** ISO time of the last open. */
  lastOpened?: string;
  /** The user's own tags, shown in the sidebar under "Tags". */
  tags?: string[];
}

export interface Book extends BookUse {
  id: string;
  title: string;
  url: string;
  /** Row the cover sits in, e.g. "Ultrasound". */
  shelf: string;
  kind: BookKind;
  author?: string;
  /** Optional cover image URL. */
  cover?: string;
  /** Synthetic demo entry (shown with a Mock label). */
  mock?: boolean;
  /** Comes from a folder (e.g. the NAS library), not the user's list: no edit button. */
  fixed?: boolean;
  addedAt: string;
}


/** Last scan of a book folder the backend serves (GET /api/library/<name>); kept locally so the shelf shows offline. */
export interface NasLibrary {
  files: { name: string; size: number; modified: number }[]; scannedAt?: number; newest?: number | null; error?: string;
  /** Favorites, opens and tags for folder books, keyed by book id ("nas:<file>"); survives rescans. */
  meta?: Record<string, BookUse>;
}

export const NAS_SHELF = "NAS Library";

/** "Bland, Martin - An Introduction to Medical Statistics (2015).pdf" -> title + author for the cover. */
export function parseBookFile(file: string): { title: string; author?: string } {
  let base = file.replace(/\.(pdf|epub)$/i, "").trim();
  // "McGee-Evidence-Based-Physical-Diagnosis-6e" has no spaces: read its dashes and underscores as spaces.
  if (!/\s/.test(base)) base = base.replace(/[-_]+/g, " ");
  const m = /^(.{2,45}?) - (.+)$/.exec(base);
  if (m && (/,| et al\.?| and /.test(m[1]) || /^[A-Z][a-z]+$/.test(m[1]))) return { title: m[2].trim(), author: m[1].trim() };
  // "Goldman L., Cooney K. Goldman-Cecil Medicine 27ed 2024": surnames with initials, then the title.
  const n = /^((?:[A-Z][\w'’-]+ [A-Z]\.,? )+)(.{3,})$/.exec(base);
  if (n) return { title: n[2].trim(), author: n[1].trim().replace(/,$/, "") };
  return { title: base };
}

/** Raise when the backend starts choosing covers differently, so browsers drop the ones they kept. */
const COVER_VERSION = 2;

/** Books for the NAS Library shelf: each opens the file through the backend's read-only folder route. */
export function nasBooks(lib: NasLibrary, site = "library"): Book[] {
  return lib.files.map((f) => {
    const { title, author } = parseBookFile(f.name);
    const id = `nas:${f.name}`;
    const file = encodeURIComponent(f.name);
    // The backend renders the first page (PDF) or the book's own cover (EPUB) as the cover image.
    return { ...lib.meta?.[id], id, title, author, url: `/api/local/${site}/${file}`, cover: `/api/cover/${site}/${file}?v=${COVER_VERSION}`, shelf: NAS_SHELF, kind: "book", fixed: true, addedAt: new Date(f.modified * 1000).toISOString() };
  });
}

export function matchesBook(b: Book, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [b.title, b.author ?? "", b.shelf, ...(b.tags ?? [])].some((s) => s.toLowerCase().includes(q));
}

/** Small corner badge: "Chapter", or the edition year in the title. */
export function bookBadge(b: Book): string | null {
  if (b.kind === "chapter") return "Chapter";
  return b.title.match(/\b(19|20)\d{2}\b/)?.[0] ?? null;
}

const COVER_COLORS = ["#0f766e", "#1d4ed8", "#7c3aed", "#b91c1c", "#c2410c", "#15803d", "#0e7490", "#be185d", "#4338ca", "#a16207"];

/** Stable cover colour from the title, so a book keeps its look. */
export function coverColor(title: string): string {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COVER_COLORS[h % COVER_COLORS.length];
}

/** Split "Urgent Care Dermatology: Symptom-Based Diagnosis" into title and subtitle for the cover. */
export function coverLines(title: string): { main: string; sub?: string } {
  const i = title.indexOf(":");
  return i > 0 ? { main: title.slice(0, i).trim(), sub: title.slice(i + 1).trim() } : { main: title };
}

/**
 * Where the cover image comes from: the book's own cover link (NAS files get a rendered first page), else, for a
 * book that is only a link (e.g. ClinicalKey), a one-time Open Library lookup by title through the backend.
 * Chapters and demo books get none, so they keep the cover drawn from the title.
 */
export function coverSrc(b: Book): string | undefined {
  if (b.cover?.trim()) return b.cover.trim();
  if (b.kind !== "book" || b.mock || b.fixed) return undefined;
  const q = new URLSearchParams({ title: b.title });
  if (b.author) q.set("author", b.author);
  return `/api/cover-lookup?${q}`;
}

/** Links may be absolute (http/https) or a CQ OS backend path ("/api/local/library/"), e.g. a NAS folder the backend lists. */
export function isBookUrl(url: string): boolean {
  return /^https?:\/\/\S+$/i.test(url.trim()) || /^\/api\/\S*$/.test(url.trim());
}

export function bookHref(url: string, base = ""): string {
  const u = url.trim();
  return u.startsWith("/api/") ? `${base}${u}` : u;
}

/** Host shown under the cover, e.g. "ClinicalKey". */
export function sourceLabel(url: string): string {
  if (url.startsWith("/api/local/")) return "NAS";
  try {
    const host = new URL(url).hostname;
    if (/clinicalkey/i.test(host)) return "ClinicalKey";
    return host.replace(/^www\./, "");
  } catch { return ""; }
}

/* ---------- Library: favorites, tags and Include/Exclude filters ---------- */

const time = (iso?: string) => (iso ? Date.parse(iso) || 0 : 0);
const covers = (books: Book[]) => books.filter((b) => b.kind !== "link");

/** One more open, now. Works on a Book or on a folder book's BookUse. */
export function recordOpen<T extends BookUse>(x: T, now = new Date()): T {
  return { ...x, openCount: (x.openCount ?? 0) + 1, lastOpened: now.toISOString() };
}

/** The Favorites row at the top of the library: last opened first; may be empty. */
export function favoriteBooks(books: Book[], limit = 20): Book[] {
  return covers(books).filter((b) => b.favorite)
    .sort((a, b) => time(b.lastOpened) - time(a.lastOpened) || a.title.localeCompare(b.title)).slice(0, limit);
}

export const TAG_GROUPS = ["Status", "Format", "Source", "Edition", "Tags"] as const;
export type TagGroup = (typeof TAG_GROUPS)[number];
export interface BookTag { key: string; group: TagGroup; label: string }
const EDITIONS = ["2025 or later", "2020–2024", "2010–2019", "Before 2010", "No year"] as const;

/** Latest year in the title ("… 2ed 2024", "(10th ed., 2011)"), or null. */
export function editionYear(title: string): number | null {
  const years = [...title.matchAll(/\b(19|20)\d{2}\b/g)].map((m) => Number(m[0]));
  return years.length ? Math.max(...years) : null;
}

function editionOf(title: string): (typeof EDITIONS)[number] {
  const y = editionYear(title);
  if (y === null) return "No year";
  return y >= 2025 ? "2025 or later" : y >= 2020 ? "2020–2024" : y >= 2010 ? "2010–2019" : "Before 2010";
}

const tag = (group: TagGroup, label: string): BookTag => ({ key: `${group}:${label}`, group, label });

/** Every tag a book carries: its use status, format, source, edition and the user's own tags. */
export function tagsOf(b: Book): BookTag[] {
  const out: BookTag[] = [];
  if (b.favorite) out.push(tag("Status", "Favorite"));
  out.push(tag("Status", (b.openCount ?? 0) > 0 ? "Opened" : "Not opened yet"));
  out.push(tag("Format", b.kind === "chapter" ? "Chapter" : "Book"));
  out.push(tag("Source", sourceLabel(b.url) || "Other"));
  out.push(tag("Edition", editionOf(b.title)));
  for (const t of b.tags ?? []) if (t.trim()) out.push(tag("Tags", t.trim()));
  return out;
}

export interface TagCount extends BookTag { count: number; color: string }

/** Sidebar groups with the tags present and how many books carry each. Editions run newest first. */
export function tagIndex(books: Book[]): { group: TagGroup; tags: TagCount[] }[] {
  const counts = new Map<string, TagCount>();
  for (const b of covers(books)) for (const t of tagsOf(b)) {
    const c = counts.get(t.key);
    if (c) c.count++; else counts.set(t.key, { ...t, count: 1, color: "" });
  }
  const all = [...counts.values()];
  return TAG_GROUPS.map((group) => {
    const tags = all.filter((t) => t.group === group);
    if (group === "Edition") tags.sort((a, b) => EDITIONS.indexOf(a.label as never) - EDITIONS.indexOf(b.label as never));
    else tags.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    // The user's tags get distinct colours in list order; other groups share one colour.
    tags.forEach((t, i) => { t.color = GROUP_COLORS[group] ?? TAG_COLORS[i % TAG_COLORS.length]; });
    return { group, tags };
  }).filter((g) => g.tags.length);
}

export type TagFilter = "in" | "out";
export type TagFilters = Record<string, TagFilter>;

/** Click on a tag chip: off -> include -> exclude -> off. */
export function cycleFilter(filters: TagFilters, key: string): TagFilters {
  const next = { ...filters };
  if (!next[key]) next[key] = "in";
  else if (next[key] === "in") next[key] = "out";
  else delete next[key];
  return next;
}

/**
 * Search plus tag filters. Included tags in the same group are alternatives (NAS OR ClinicalKey);
 * different groups must all match (NAS AND Favorite). Any excluded tag hides the book.
 */
export function filterBooks(books: Book[], query: string, filters: TagFilters): Book[] {
  const include = new Map<string, Set<string>>();
  const exclude = new Set<string>();
  for (const [key, f] of Object.entries(filters)) {
    if (f === "out") { exclude.add(key); continue; }
    const group = key.slice(0, key.indexOf(":"));
    include.set(group, (include.get(group) ?? new Set()).add(key));
  }
  return covers(books).filter((b) => {
    if (!matchesBook(b, query)) return false;
    const keys = new Set(tagsOf(b).map((t) => t.key));
    for (const k of exclude) if (keys.has(k)) return false;
    for (const set of include.values()) if (![...set].some((k) => keys.has(k))) return false;
    return true;
  });
}

const TAG_COLORS = ["#2dd4bf", "#60a5fa", "#c084fc", "#f87171", "#4ade80", "#f472b6", "#818cf8", "#a3e635", "#fda4af", "#93c5fd"];
const GROUP_COLORS: Partial<Record<TagGroup, string>> = { Status: "#facc15", Format: "#94a3b8", Source: "#22d3ee", Edition: "#fb923c" };

/** Chip colour for a tag not in the index (e.g. an active filter whose books are gone): stable from the name. */
export function tagColor(t: BookTag): string {
  const fixed = GROUP_COLORS[t.group];
  if (fixed) return fixed;
  let h = 0;
  for (const ch of t.label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLORS[h % TAG_COLORS.length];
}

/** "a, b ,, c" -> ["a", "b", "c"], without duplicates. */
export function parseTags(text: string): string[] {
  return [...new Set(text.split(",").map((t) => t.trim()).filter(Boolean))];
}

/** True for a link to the top of the NAS book folder itself, whose books are already in the library. */
export function isNasFolderLink(url: string, site = "library"): boolean {
  return new RegExp(`^/api/local/${site}/?$`).test(url.trim());
}

/** Cover width in pixels for each cover view, set with the size slider. */
export const COVER_SIZE = { min: 70, max: 260, step: 10, grid: 150, compact: 100 } as const;
export type CoverSizes = { grid: number; compact: number };

/** Saved cover sizes, with anything missing or out of range put right. */
export function coverSizes(saved: unknown): CoverSizes {
  const s = (saved ?? {}) as Partial<Record<keyof CoverSizes, unknown>>;
  const fix = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(COVER_SIZE.max, Math.max(COVER_SIZE.min, v)) : or);
  return { grid: fix(s.grid, COVER_SIZE.grid), compact: fix(s.compact, COVER_SIZE.compact) };
}

/** How the library orders its books. */
export type BookSort = "title" | "author" | "added" | "opened" | "most" | "favorites";
export const BOOK_SORTS: { id: BookSort; label: string }[] = [
  { id: "title", label: "Name A–Z" },
  { id: "author", label: "Author A–Z" },
  { id: "added", label: "Recently added" },
  { id: "opened", label: "Recently opened" },
  { id: "most", label: "Most opened" },
  { id: "favorites", label: "Favorites first" },
];

/** Sorts a copy of `books`; ties keep their current order. Pure, for tests. */
export function sortBooks(books: Book[], sort: BookSort): Book[] {
  const t = (b: Book) => b.title.replace(/^(the|a|an)\s+/i, "").toLocaleLowerCase();
  const by: Record<BookSort, (a: Book, b: Book) => number> = {
    title: (a, b) => t(a).localeCompare(t(b), undefined, { numeric: true }),
    author: (a, b) => (!a.author ? 1 : 0) - (!b.author ? 1 : 0) || (a.author ?? "").localeCompare(b.author ?? "") || t(a).localeCompare(t(b)),
    added: (a, b) => (b.addedAt ?? "").localeCompare(a.addedAt ?? ""),
    opened: (a, b) => (b.lastOpened ?? "").localeCompare(a.lastOpened ?? ""),
    most: (a, b) => (b.openCount ?? 0) - (a.openCount ?? 0),
    favorites: (a, b) => Number(!!b.favorite) - Number(!!a.favorite),
  };
  return [...books].sort(by[sort]);
}
