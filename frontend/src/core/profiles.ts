// People who share this CQ OS (e.g. CQ and TQ). Each profile has its own tasks, projects,
// habits, books, reading list, settings and sidebar; the App Launcher's apps and the
// infrastructure map are shared. There is no login: the active profile is remembered per
// browser, and switching reloads the page so every collection is read for that person.
// The first profile ("CQ") keeps the original, unprefixed storage keys, so existing data is untouched.

export interface Profile {
  id: string;
  name: string;
  /** Habit Tracker profile to read for this person (defaults to the id). */
  habitProfile?: string;
  color?: string;
}

export const OWNER_ID = "CQ";
export const DEFAULT_PROFILES: Profile[] = [{ id: OWNER_ID, name: "CQ", color: "#0f766e" }];

/** Collections every profile shares. Everything else is per person. */
export const SHARED_KEYS = new Set(["apps", "categories", "infra", "profiles"]);

const ACTIVE_KEY = "cqos.activeProfile";

export function profileIdOk(id: string): boolean {
  return /^[A-Za-z][A-Za-z0-9]{0,11}$/.test(id);
}

export function activeProfileId(): string {
  try {
    // A bookmark like http://…:5173/?profile=TQ opens (and remembers) that person's CQ OS.
    const fromUrl = typeof location !== "undefined" ? new URLSearchParams(location.search).get("profile") : null;
    if (fromUrl && profileIdOk(fromUrl)) {
      localStorage.setItem(ACTIVE_KEY, fromUrl.toUpperCase());
      // Applied once, then dropped from the address bar, so switching person later isn't undone by a reload.
      history.replaceState(history.state, "", withoutProfileParam(location.href));
    }
    const id = typeof localStorage !== "undefined" ? localStorage.getItem(ACTIVE_KEY) : null;
    return id && profileIdOk(id) ? id : OWNER_ID;
  } catch { return OWNER_ID; }
}

/** Remember the profile for this browser and reload so all data is read for that person. */
export function switchProfile(id: string, reload = true): void {
  if (!profileIdOk(id)) return;
  try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* private mode */ }
  if (!reload || typeof window === "undefined") return;
  const clean = withoutProfileParam(window.location.href);
  // Same address: a real reload (replace() with only a #hash would not reload the page).
  if (clean === window.location.href) window.location.reload();
  else window.location.replace(clean);
}

/** The same address without ?profile=… (keeps the #/page). */
export function withoutProfileParam(href: string): string {
  const u = new URL(href);
  u.searchParams.delete("profile");
  return u.toString();
}

/** Storage / backend key for a collection: the owner and shared collections keep the plain key. */
export function scopedKey(key: string, profile: string = activeProfileId()): string {
  return profile === OWNER_ID || SHARED_KEYS.has(key) ? key : `${profile}__${key}`;
}

/** Short id from a name: "Tiffany" -> "TI", "T Q" -> "TQ". */
export function newProfileId(name: string, taken: string[]): string {
  const letters = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  let base = (name.trim().split(/\s+/).length > 1 ? name.trim().split(/\s+/).map((w) => w[0]).join("") : letters.slice(0, 2)).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]/.test(base)) base = `P${base}`;
  base = base.slice(0, 10) || "P";
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}${i}`;
  return id;
}
