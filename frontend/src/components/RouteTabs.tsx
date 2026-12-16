import { useLocation, useNavigate } from "react-router-dom";
import { Tabs } from "./ui";

export interface RouteTab { to: string; label: string }

/** Tabs that switch between sibling pages, so several pages read as one (each keeps its own URL for links, voice and docs). */
export function RouteTabs({ tabs }: { tabs: readonly RouteTab[] }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = (tabs.find((t) => pathname === t.to) ?? tabs.find((t) => pathname.startsWith(`${t.to}/`)))?.to ?? tabs[0].to;
  return <Tabs value={current} onChange={(to) => navigate(to)} items={tabs.map((t) => ({ id: t.to, label: t.label }))} />;
}

export const RESEARCH_TABS: RouteTab[] = [
  { to: "/research", label: "Overview" },
  { to: "/writing", label: "Writing" },
  { to: "/zotero", label: "Zotero" },
];

export const WORK_TABS: RouteTab[] = [
  { to: "/projects", label: "Projects" },
  { to: "/tasks", label: "Tasks" },
];

export const SYSTEM_TABS: RouteTab[] = [
  { to: "/infra", label: "Infrastructure" },
  { to: "/architecture", label: "Architecture" },
  { to: "/map", label: "Ecosystem" },
];
