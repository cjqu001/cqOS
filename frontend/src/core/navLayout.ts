import type { RouteDef } from "./commands";

/** Sidebar shows these first, in this order, until the user changes it. */
export const DEFAULT_PINNED = ["/", "/projects", "/inbox", "/knowledge", "/launcher"];

/** Never hidden, so the user can always get back to the controls. */
export const ALWAYS_SHOWN = new Set(["/", "/settings"]);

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

export function navLayout(routes: RouteDef[], prefs: NavPrefs): NavLayout {
  const byPath = new Map(routes.map((r) => [r.path, r]));
  const pins = pinnedPaths(prefs).filter((p) => byPath.has(p));
  const hidden = new Set((prefs.sidebarHidden ?? []).filter((p) => !ALWAYS_SHOWN.has(p)));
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
    sidebarHidden: (prefs.sidebarHidden ?? []).filter((p) => p !== path),
  };
}

/** Hide or show a page in the sidebar. Hiding also unpins it. Pages stay reachable from search and voice. */
export function toggleHidden(prefs: NavPrefs, path: string): NavPrefs {
  if (ALWAYS_SHOWN.has(path)) return prefs;
  const hidden = prefs.sidebarHidden ?? [];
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
