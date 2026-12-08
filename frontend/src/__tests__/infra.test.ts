import { describe, expect, it } from "vitest";
import {
  EMPTY_INFRA, infraStats, infraToJson, inventoryRows, matchesInfra, placeHosts, resolveStage, serviceHref, servicesByHost, validateInfra,
  type Infra,
} from "../core/infra";
import { SEED_INFRA } from "../data/infrastructure";
import { DEFAULT_APPS } from "../data/apps";
import { buildCommands, interpret } from "../core/commands";

const tiny: Infra = {
  mock: false,
  networks: [{ id: "lan", name: "LAN", kind: "lan" }, { id: "vpn", name: "VPN", kind: "vpn" }],
  hosts: [
    { id: "nas", name: "NAS", kind: "nas", networks: ["lan", "vpn"] },
    { id: "phone", name: "Phone", kind: "phone", networks: ["vpn"] },
    { id: "lost", name: "Lost box", kind: "server", networks: ["gone"] },
  ],
  services: [
    { id: "b", name: "Beta", host: "nas", kind: "self-hosted", port: 2 },
    { id: "a", name: "Alpha", host: "nas", kind: "project", url: "http://nas.lan:1" },
  ],
  projects: [{ id: "p", name: "P", deployed: "nas", code: "GitHub" }],
};

describe("infrastructure", () => {
  it("draws each host in its first network and lists it as a member of the others", () => {
    const zones = placeHosts(tiny);
    const lan = zones.find((z) => z.network?.id === "lan")!;
    const vpn = zones.find((z) => z.network?.id === "vpn")!;
    expect(lan.hosts.map((h) => h.id)).toEqual(["nas"]);
    expect(vpn.hosts.map((h) => h.id)).toEqual(["phone"]);
    expect(vpn.members.map((h) => h.id)).toEqual(["nas"]);
    const orphan = zones.find((z) => z.network === null)!;
    expect(orphan.hosts.map((h) => h.id)).toEqual(["lost"]);
  });

  it("groups services by host and sorts the inventory by network, host, name", () => {
    expect(servicesByHost(tiny).nas.map((s) => s.id)).toEqual(["b", "a"]);
    expect(servicesByHost(tiny).phone).toEqual([]);
    expect(inventoryRows(tiny).map((r) => r.service.name)).toEqual(["Alpha", "Beta"]);
  });

  it("only links http(s) URLs", () => {
    expect(serviceHref({ url: "http://nas.lan:1" })).toBe("http://nas.lan:1");
    expect(serviceHref({ url: "javascript:alert(1)" })).toBeUndefined();
    expect(serviceHref({})).toBeUndefined();
  });

  it("resolves project stages to hosts or keeps text", () => {
    expect(resolveStage(tiny, "nas")?.host?.name).toBe("NAS");
    expect(resolveStage(tiny, "GitHub")).toEqual({ label: "GitHub" });
    expect(resolveStage(tiny, " ")).toBeNull();
  });

  it("filters case-insensitively across fields, including ports", () => {
    expect(matchesInfra("jelly", "Jellyfin")).toBe(true);
    expect(matchesInfra("8096", "x", 8096)).toBe(true);
    expect(matchesInfra("", "anything")).toBe(true);
    expect(matchesInfra("zzz", "Jellyfin", undefined)).toBe(false);
  });

  it("validates a good inventory, clears the mock flag and round-trips through the editor JSON", () => {
    const r = validateInfra(JSON.parse(infraToJson(SEED_INFRA)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.infra.mock).toBe(false);
    expect(infraStats(r.infra)).toEqual(infraStats(SEED_INFRA));
    expect(validateInfra(JSON.parse(infraToJson(EMPTY_INFRA))).ok).toBe(true);
  });

  it("reports broken references, duplicates, bad ports and unsafe URLs", () => {
    const r = validateInfra({
      networks: [{ id: "lan", name: "LAN" }, { id: "lan", name: "Dup" }],
      hosts: [{ id: "h", name: "H", networks: ["nope"] }],
      services: [{ id: "s", name: "S", host: "ghost", port: 70000, url: "ftp://x" }, { name: "No id", host: "h" }],
      projects: "oops",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const all = r.errors.join("\n");
    expect(all).toContain('networks id "lan" is used twice');
    expect(all).toContain('network "nope"');
    expect(all).toContain('host "ghost"');
    expect(all).toContain("invalid port");
    expect(all).toContain("http:// or https://");
    expect(all).toContain('services[1] needs an "id"');
    expect(all).toContain('"projects" must be a list');
    expect(validateInfra([]).ok).toBe(false);
  });

  it("keeps the example inventory internally consistent and linked to launcher apps", () => {
    expect(validateInfra(SEED_INFRA).ok).toBe(true);
    const appIds = new Set(DEFAULT_APPS.map((a) => a.id));
    for (const s of SEED_INFRA.services) if (s.appId) expect(appIds.has(s.appId), s.appId).toBe(true);
    expect(SEED_INFRA.mock).toBe(true);
  });

  it("is reachable by voice", () => {
    const cmds = buildCommands(DEFAULT_APPS);
    expect(interpret("show my servers", cmds)?.command.id).toBe("nav:/infra");
    expect(interpret("open my networks", cmds)?.command.id).toBe("nav:/infra");
    expect(interpret("where do my projects run", cmds)?.command.id).toBe("act:infra-projects");
    expect(interpret("open the ecosystem map", cmds)?.command.id).toBe("nav:/map");
  });
});
