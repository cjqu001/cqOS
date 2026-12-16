import { describe, expect, it } from "vitest";
import { buildSystemGraph, layoutGraph, matchNodes, neighbours } from "../core/systemGraph";
import type { Infra } from "../core/infra";
import type { AppEntry, Category } from "../core/types";

const app = (id: string, category: string, url = ""): AppEntry =>
  ({ id, name: id, description: "", url, category, aliases: [], order: 0, icon: "Globe" }) as unknown as AppEntry;
const cats: Category[] = [{ id: "media", name: "Media", order: 0 }, { id: "empty", name: "Empty", order: 1 }];
const infra: Infra = {
  mock: false,
  networks: [{ id: "lan", name: "Home LAN", kind: "lan" }],
  hosts: [{ id: "nas", name: "NAS", kind: "nas", networks: ["lan", "gone"] }],
  services: [
    { id: "jf", name: "Jellyfin", host: "nas", kind: "self-hosted", port: 8096, appId: "jellyfin", status: "up" },
    { id: "pg", name: "Postgres", host: "nas", kind: "infra", port: 5432 },
    { id: "orphan", name: "Orphan", host: "missing", kind: "dev" },
  ],
  projects: [],
};

describe("system map graph", () => {
  const apps = [app("jellyfin", "media", "http://nas:8096"), app("stray", "nowhere")];
  const g = buildSystemGraph(apps, cats, infra);
  const ids = g.nodes.map((n) => n.id);

  it("joins apps (by category) to machines (by service) and machines to networks", () => {
    expect(ids).toEqual(expect.arrayContaining(["core", "cat:media", "cat:other", "app:jellyfin", "app:stray", "net:lan", "host:nas", "svc:pg"]));
    expect(ids).not.toContain("cat:empty");
    // A service that is a registry app is the app itself, linked to its machine.
    expect(ids).not.toContain("svc:jf");
    expect(g.edges).toContainEqual({ from: "app:jellyfin", to: "host:nas", kind: "runs-on" });
    expect(g.nodes.find((n) => n.id === "app:jellyfin")?.status).toBe("up");
    // Unknown networks and hosts are skipped, not invented.
    expect(g.edges.filter((e) => e.kind === "on-network")).toEqual([{ from: "host:nas", to: "net:lan", kind: "on-network" }]);
    expect(ids).not.toContain("svc:orphan");
    expect(neighbours(g, "host:nas").sort()).toEqual(["app:jellyfin", "net:lan", "svc:pg"]);
  });

  it("shows one half at a time", () => {
    const appsOnly = buildSystemGraph(apps, cats, infra, "apps");
    expect(appsOnly.nodes.some((n) => n.kind === "host")).toBe(false);
    const machines = buildSystemGraph(apps, cats, infra, "machines");
    expect(machines.nodes.some((n) => n.kind === "app" || n.kind === "core")).toBe(false);
    // Without the app, the Jellyfin service is drawn as a service.
    expect(machines.nodes.map((n) => n.id)).toContain("svc:jf");
  });

  it("finds nodes by label or detail", () => {
    expect([...matchNodes(g, "5432")]).toEqual(["svc:pg"]);
    expect(matchNodes(g, "  ").size).toBe(0);
  });

  it("lays out every node inside the canvas, the same way each time", () => {
    const a = layoutGraph(g, 800, 600, 120);
    const b = layoutGraph(g, 800, 600, 120);
    expect(a).toEqual(b);
    for (const p of Object.values(a)) {
      expect(p.x).toBeGreaterThanOrEqual(40); expect(p.x).toBeLessThanOrEqual(760);
      expect(p.y).toBeGreaterThanOrEqual(30); expect(p.y).toBeLessThanOrEqual(570);
    }
    // Linked nodes end up closer than the canvas diagonal suggests.
    const d = (x: string, y: string) => Math.hypot(a[x].x - a[y].x, a[x].y - a[y].y);
    expect(d("host:nas", "net:lan")).toBeLessThan(400);
  });
});
