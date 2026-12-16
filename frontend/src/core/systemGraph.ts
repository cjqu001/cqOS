// System Map: one node graph that joins the app registry (what you use) with the
// infrastructure inventory (where it runs). Pure functions so the graph and the
// layout are tested; the page only draws and handles the pointer.
import type { Infra, ServiceStatus } from "./infra";
import type { AppEntry, Category } from "./types";

export type GNodeKind = "core" | "category" | "app" | "network" | "host" | "service";
export type GLayer = "all" | "apps" | "machines";

export interface GNode {
  id: string;
  kind: GNodeKind;
  label: string;
  /** Short second line: host:port, network range, category… */
  sub?: string;
  url?: string;
  /** Registry app this node opens. */
  appId?: string;
  status?: ServiceStatus;
}

export interface GEdge { from: string; to: string; kind: "has" | "runs-on" | "on-network" }
export interface SystemGraph { nodes: GNode[]; edges: GEdge[] }
export type Positions = Record<string, { x: number; y: number }>;

/** Apps hang off CQ OS by category; services hang off their machine, machines off their networks.
 *  A service that is a registry app becomes one node (the app) linked to its machine, which is what ties the two halves together. */
export function buildSystemGraph(apps: AppEntry[], categories: Category[], infra: Infra, layer: GLayer = "all"): SystemGraph {
  const nodes: GNode[] = [];
  const edges: GEdge[] = [];
  const withApps = layer !== "machines";
  const withMachines = layer !== "apps";
  const appIds = new Set(withApps ? apps.map((a) => a.id) : []);

  if (withApps) {
    nodes.push({ id: "core", kind: "core", label: "CQ OS", sub: "command center" });
    const known = new Set(categories.map((c) => c.id));
    for (const c of [...categories].sort((a, b) => a.order - b.order)) {
      if (!apps.some((a) => a.category === c.id)) continue;
      nodes.push({ id: `cat:${c.id}`, kind: "category", label: c.name });
      edges.push({ from: "core", to: `cat:${c.id}`, kind: "has" });
    }
    if (apps.some((a) => !known.has(a.category))) {
      nodes.push({ id: "cat:other", kind: "category", label: "Other" });
      edges.push({ from: "core", to: "cat:other", kind: "has" });
    }
    for (const a of [...apps].sort((x, y) => x.order - y.order)) {
      nodes.push({ id: `app:${a.id}`, kind: "app", label: a.name, sub: a.description, url: a.url || undefined, appId: a.id });
      edges.push({ from: known.has(a.category) ? `cat:${a.category}` : "cat:other", to: `app:${a.id}`, kind: "has" });
    }
  }

  if (withMachines) {
    for (const n of infra.networks) nodes.push({ id: `net:${n.id}`, kind: "network", label: n.name, sub: n.cidr });
    const nets = new Set(infra.networks.map((n) => n.id));
    for (const h of infra.hosts) {
      nodes.push({ id: `host:${h.id}`, kind: "host", label: h.name, sub: h.os, url: h.url });
      for (const n of h.networks) if (nets.has(n)) edges.push({ from: `host:${h.id}`, to: `net:${n}`, kind: "on-network" });
    }
    const hosts = new Set(infra.hosts.map((h) => h.id));
    for (const s of infra.services) {
      if (!hosts.has(s.host)) continue;
      if (s.appId && appIds.has(s.appId)) {
        edges.push({ from: `app:${s.appId}`, to: `host:${s.host}`, kind: "runs-on" });
        const app = nodes.find((n) => n.id === `app:${s.appId}`);
        if (app && s.status) app.status = s.status;
        continue;
      }
      nodes.push({ id: `svc:${s.id}`, kind: "service", label: s.name, sub: s.port ? `port ${s.port}` : undefined, url: s.url, appId: s.appId, status: s.status });
      edges.push({ from: `svc:${s.id}`, to: `host:${s.host}`, kind: "runs-on" });
    }
  }
  return { nodes, edges };
}

/** Ids of the nodes directly linked to one node. */
export function neighbours(g: SystemGraph, id: string): string[] {
  return g.edges.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : []));
}

/** Nodes whose label or second line contains the query (case-insensitive). */
export function matchNodes(g: SystemGraph, query: string): Set<string> {
  const q = query.trim().toLowerCase();
  if (!q) return new Set();
  return new Set(g.nodes.filter((n) => [n.label, n.sub ?? ""].some((s) => s.toLowerCase().includes(q))).map((n) => n.id));
}

/** Force-directed layout (Fruchterman–Reingold with a pull to the centre). Deterministic: same graph, same picture. */
export function layoutGraph(g: SystemGraph, width: number, height: number, iterations = 320): Positions {
  const n = g.nodes.length;
  const pos: Positions = {};
  if (!n) return pos;
  const cx = width / 2, cy = height / 2;
  // Start on a golden-angle spiral so nothing overlaps and no randomness is needed.
  g.nodes.forEach((node, i) => {
    const r = Math.sqrt((i + 0.5) / n) * Math.min(width, height) * 0.45;
    const a = i * 2.399963;
    pos[node.id] = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
  const k = Math.sqrt((width * height) / n) * 0.62;
  const ids = g.nodes.map((x) => x.id);
  const edges = g.edges.filter((e) => pos[e.from] && pos[e.to]);
  let t = Math.min(width, height) / 8;
  const cool = t / (iterations + 1);
  for (let it = 0; it < iterations; it++) {
    const disp: Record<string, { x: number; y: number }> = {};
    for (const id of ids) disp[id] = { x: 0, y: 0 };
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = pos[ids[i]], b = pos[ids[j]];
        let dx = a.x - b.x, dy = a.y - b.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) { dx = 0.01 * (i - j); dy = 0.01; d = Math.hypot(dx, dy); }
        const f = (k * k) / d;
        disp[ids[i]].x += (dx / d) * f; disp[ids[i]].y += (dy / d) * f;
        disp[ids[j]].x -= (dx / d) * f; disp[ids[j]].y -= (dy / d) * f;
      }
    }
    for (const e of edges) {
      const a = pos[e.from], b = pos[e.to];
      const dx = a.x - b.x, dy = a.y - b.y;
      const d = Math.max(Math.hypot(dx, dy), 0.01);
      const f = (d * d) / k;
      disp[e.from].x -= (dx / d) * f; disp[e.from].y -= (dy / d) * f;
      disp[e.to].x += (dx / d) * f; disp[e.to].y += (dy / d) * f;
    }
    for (const id of ids) {
      const p = pos[id], v = disp[id];
      v.x += (cx - p.x) * 0.02 * k / 10; v.y += (cy - p.y) * 0.02 * k / 10;
      const d = Math.max(Math.hypot(v.x, v.y), 0.01);
      p.x = Math.min(width - 40, Math.max(40, p.x + (v.x / d) * Math.min(d, t)));
      p.y = Math.min(height - 30, Math.max(30, p.y + (v.y / d) * Math.min(d, t)));
    }
    t = Math.max(t - cool, 1);
  }
  return pos;
}
