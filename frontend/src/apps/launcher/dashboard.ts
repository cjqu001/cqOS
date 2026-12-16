// Home Dashboard: the app registry as a plain start page (tiles that open each
// service). Pure helpers so the grouping and filtering are tested.
import type { AppEntry, Category } from "../../core/types";

export interface DashSection { id: string; name: string; apps: AppEntry[] }

/** Apps with somewhere to go (any URL scheme), grouped by category in the user's order. */
export function dashboardSections(apps: AppEntry[], categories: Category[], query = ""): DashSection[] {
  const q = query.trim().toLowerCase();
  const linked = [...apps]
    .filter((a) => a.url.trim())
    .filter((a) => !q || [a.name, a.description, hostLabel(a.url), ...a.aliases].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => a.order - b.order);
  const known = new Set(categories.map((c) => c.id));
  const sections = [...categories].sort((a, b) => a.order - b.order)
    .map((c) => ({ id: c.id, name: c.name, apps: linked.filter((a) => a.category === c.id) }));
  const other = linked.filter((a) => !known.has(a.category));
  if (other.length) sections.push({ id: "other", name: "Other", apps: other });
  return sections.filter((s) => s.apps.length);
}

/** "home-nas:5055" for LAN services, "github.com" for sites, the scheme for app links. */
export function hostLabel(url: string): string {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return u.protocol.replace(/:$/, "");
    return u.host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export const isWebUrl = (url: string) => /^https?:\/\//i.test(url);
