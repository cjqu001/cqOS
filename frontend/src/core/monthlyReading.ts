// A reading that comes back once a month (e.g. the "Monthly Motivation" PDF).
// The file itself stays private: `source` is either a URL or the name of a file in the
// backend's git-ignored backend/data/reading folder, served by GET /api/reading/<name>.
// From the 1st of each month the dashboard shows it prominently until it is opened;
// after that it stays one click away in the dashboard header and via "open monthly motivation".
import { apiBase } from "./backend";
import { store } from "./store";
import type { MonthlyReading } from "./types";

/** "2026-12" */
export function monthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function readingConfigured(r?: MonthlyReading): r is MonthlyReading {
  return !!r?.source?.trim();
}

/** Due when configured and not yet opened this calendar month. */
export function readingDue(r: MonthlyReading | undefined, today: Date = new Date()): boolean {
  return readingConfigured(r) && r.readMonth !== monthKey(today);
}

export function readingHref(r: MonthlyReading, base: string = apiBase()): string {
  const s = r.source.trim();
  return /^https?:\/\//i.test(s) ? s : `${base}/api/reading/${encodeURIComponent(s)}`;
}

export function readingTitle(r?: MonthlyReading): string {
  return r?.title?.trim() || "Monthly reading";
}

/** Open the reading in a new tab and count it as read for this month. */
export function openMonthlyReading(): string | null {
  const r = store.get("settings").monthlyReading;
  if (!readingConfigured(r)) return null;
  window.open(readingHref(r), "_blank", "noopener");
  markReading(monthKey());
  return `Opened ${readingTitle(r)}`;
}

/** Set (or with undefined, clear) the month the reading was last opened. */
export function markReading(month: string | undefined): void {
  const s = store.get("settings");
  if (!s.monthlyReading) return;
  store.set("settings", { ...s, monthlyReading: { ...s.monthlyReading, readMonth: month } });
}
