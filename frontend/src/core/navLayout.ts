import type { RouteDef } from "./commands";
import type { AppEntry } from "./types";

/** Sidebar shows these first, in this order, until the user changes it. */
export const DEFAULT_PINNED = ["/launcher", "/projects", "/knowledge"];

/** Hidden until the user shows them again (still reachable from search and voice).
 *  Ecosystem, Infrastructure and Architecture are tabs of the System Map, Writing and Zotero tabs of Research,
 *  Tasks a tab of Projects, the finance dashboard a tile
 *  on the App Launcher, and the App Launcher is the start page (Today stays at /today). */
export const DEFAULT_HIDDEN = ["/today", "/inbox", "/tasks", "/media", "/files", "/finances", "/writing", "/zotero", "/map", "/infra", "/architecture", "/research", "/review"];

/** Sidebar pages in on-screen order (pinned, then More), for the Alt+1…Alt+9 shortcuts. */
export function sidebarOrder(routes: RouteDef[], prefs: NavPrefs): string[] {
  const l = navLayout(routes, prefs);
  return [...l.pinned, ...l.more].map((r) => r.path);
}

/** Never hidden, so the user can always get back to the controls. */
export const ALWAYS_SHOWN = new Set(["/launcher", "/settings"]);

export interface NavPrefs {
  sidebarPinned?: string[];
  sidebarHidden?: string[];
}

export interface NavLayout {
  pinned: RouteDef[];
  /** Everything not pinned and not hidden, in the routes' own order. */
  more: RouteDef[];
  hidden: RouteDef[];
}

export function pinnedPaths(prefs: NavPrefs): string[] {
  return prefs.sidebarPinned ?? DEFAULT_PINNED;
}

export function hiddenPaths(prefs: NavPrefs): string[] {
  return prefs.sidebarHidden ?? DEFAULT_HIDDEN;
}

export function navLayout(routes: RouteDef[], prefs: NavPrefs): NavLayout {
  const byPath = new Map(routes.map((r) => [r.path, r]));
  const pins = pinnedPaths(prefs).filter((p) => byPath.has(p));
  const hidden = new Set(hiddenPaths(prefs).filter((p) => !ALWAYS_SHOWN.has(p)));
  return {
    pinned: pins.map((p) => byPath.get(p)!),
    more: routes.filter((r) => !pins.includes(r.path) && !hidden.has(r.path)),
    hidden: routes.filter((r) => !pins.includes(r.path) && hidden.has(r.path)),
  };
}

/** Pin (to the end of the pinned list) or unpin a page. Pinning also unhides it. */
export function togglePin(prefs: NavPrefs, path: string): NavPrefs {
  const pins = pinnedPaths(prefs);
  const on = !pins.includes(path);
  return {
    sidebarPinned: on ? [...pins, path] : pins.filter((p) => p !== path),
    sidebarHidden: hiddenPaths(prefs).filter((p) => p !== path),
  };
}

/** Hide or show a page in the sidebar. Hiding also unpins it. Pages stay reachable from search and voice. */
export function toggleHidden(prefs: NavPrefs, path: string): NavPrefs {
  if (ALWAYS_SHOWN.has(path)) return prefs;
  const hidden = hiddenPaths(prefs);
  const on = !hidden.includes(path);
  return {
    sidebarPinned: on ? pinnedPaths(prefs).filter((p) => p !== path) : prefs.sidebarPinned,
    sidebarHidden: on ? [...hidden, path] : hidden.filter((p) => p !== path),
  };
}

/** Move a pinned page up (-1) or down (+1). */
export function movePinned(prefs: NavPrefs, path: string, dir: -1 | 1): NavPrefs {
  const pins = [...pinnedPaths(prefs)];
  const i = pins.indexOf(path);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= pins.length) return prefs;
  [pins[i], pins[j]] = [pins[j], pins[i]];
  return { ...prefs, sidebarPinned: pins };
}

/** Drop a pinned page before another pinned page (drag and drop). */
export function placePinned(prefs: NavPrefs, path: string, beforePath: string | null): NavPrefs {
  const pins = pinnedPaths(prefs).filter((p) => p !== path);
  const at = beforePath === null ? pins.length : pins.indexOf(beforePath);
  pins.splice(at < 0 ? pins.length : at, 0, path);
  return { ...prefs, sidebarPinned: pins };
}

export const RESET_NAV: NavPrefs = { sidebarPinned: undefined, sidebarHidden: undefined };

/** The app a page is linked to (Settings.pageLinks), if it exists and has a URL. */
export function linkedApp(path: string, links: Record<string, string> | undefined, apps: AppEntry[]): AppEntry | undefined {
  const id = links?.[path];
  const app = id ? apps.find((a) => a.id === id) : undefined;
  return app?.url ? app : undefined;
}

/**
 * Links saved as "http://localhost:8000/api/…" (pages this backend serves) only open on the computer
 * itself; on another device, use the address this page came from.
 */
export function deviceUrl(url: string, here = typeof location === "undefined" ? "" : location.hostname): string {
  const m = /^https?:\/\/(?:localhost|127\.0\.0\.1):8000(\/api\/.*)$/.exec(url);
  return m && here && here !== "localhost" && here !== "127.0.0.1" ? m[1] : url;
}

/** Apps open in a new tab unless the user turned on "Let apps open in this tab" and set the app to Current tab. */
export function opensInNewTab(app: Pick<AppEntry, "openIn">, honorSameTab?: boolean): boolean {
  return !(honorSameTab && app.openIn === "same");
}
