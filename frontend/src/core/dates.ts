// Small date helpers. Synthetic data is generated relative to "today" so the
// demo never looks stale.

export function isoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(base: Date | string, days: number): Date {
  const d = typeof base === "string" ? parseDate(base) : new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

export function rel(days: number): string {
  return isoDate(addDays(new Date(), days));
}

/** ISO datetime for today + days at hh:mm local time. */
export function relAt(days: number, hh: number, mm = 0): string {
  const d = addDays(new Date(), days);
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
}

export function parseDate(s: string): Date {
  // Treat bare YYYY-MM-DD as local midnight, not UTC.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(s);
}

export function daysUntil(s: string, from: Date = new Date()): number {
  const a = parseDate(isoDate(from)).getTime();
  const b = parseDate(s.slice(0, 10)).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function relativeLabel(s: string): string {
  const n = daysUntil(s);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  if (n < 0) return `${-n}d overdue`;
  if (n < 7) return parseDate(s.slice(0, 10)).toLocaleDateString(undefined, { weekday: "short" });
  return parseDate(s.slice(0, 10)).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "Done Mon, Dec 14 · 3:42 PM" for an ISO time or a local "YYYY-MM-DD HH:MM" stamp. */
export function doneLabel(when: string): string {
  const d = new Date(when.includes("T") ? when : when.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return "";
  return `Done ${d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} · ${timeLabel(d.toISOString())}`;
}

/** Local "YYYY-MM-DD HH:MM", the stamp written into Mind dump text when an item is ticked. */
export function localStamp(d: Date = new Date()): string {
  return `${isoDate(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function shortDate(s: string): string {
  return parseDate(s.slice(0, 10)).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function agoLabel(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

export function lastNDays(n: number): string[] {
  return Array.from({ length: n }, (_, i) => rel(i - n + 1));
}

export function greeting(d: Date = new Date()): string {
  const h = d.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}
