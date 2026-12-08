// Infrastructure inventory: which networks you have, which machines sit on them,
// what runs on each machine, and where each project's code, dev, deployment and
// data live. Stored as one document ("infra" collection) so it syncs to the local
// backend like every other collection and never needs to be committed.
// Pure helpers below are exported for tests.

export type NetworkKind = "lan" | "vlan" | "vpn" | "cloud" | "public";
export type HostKind = "nas" | "desktop" | "laptop" | "server" | "vps" | "pi" | "router" | "phone" | "hosted";
export type ServiceKind = "self-hosted" | "project" | "dev" | "infra";
export type ServiceStatus = "up" | "slow" | "down" | "unknown";

export interface InfraNetwork {
  id: string;
  name: string;
  kind: NetworkKind;
  /** e.g. 192.168.1.0/24 or 100.64.0.0/10 — optional, for your own reference. */
  cidr?: string;
  notes?: string;
}

export interface InfraHost {
  id: string;
  name: string;
  kind: HostKind;
  /** Network ids. The first one is where the host is drawn; the rest are shown as "also on". */
  networks: string[];
  os?: string;
  /** Admin UI for the machine itself (DSM, Proxmox, router page…). */
  url?: string;
  notes?: string;
}

export interface InfraService {
  id: string;
  name: string;
  /** Host id. */
  host: string;
  kind: ServiceKind;
  port?: number;
  url?: string;
  /** Launcher app id, so the service can open through the app registry. */
  appId?: string;
  /** Manual status; live checks (backend) replace it once your inventory is real. */
  status?: ServiceStatus;
  notes?: string;
}

export interface InfraProject {
  id: string;
  name: string;
  /** Each field is a host id (shown as that host) or free text ("GitHub", "Postgres · VPS"). */
  code?: string;
  dev?: string;
  deployed?: string;
  data?: string;
  repo?: string;
  notes?: string;
}

export interface Infra {
  /** True while the inventory is the synthetic example; cleared on the first save. */
  mock: boolean;
  networks: InfraNetwork[];
  hosts: InfraHost[];
  services: InfraService[];
  projects: InfraProject[];
}

export const NETWORK_KIND_LABELS: Record<NetworkKind, string> = {
  lan: "Local network", vlan: "VLAN", vpn: "Private mesh / VPN", cloud: "Cloud (rented)", public: "Public (hosted for you)",
};
export const NETWORK_ICONS: Record<NetworkKind, string> = { lan: "Home", vlan: "Layers", vpn: "Lock", cloud: "Cloud", public: "Globe" };
export const HOST_ICONS: Record<HostKind, string> = {
  nas: "HardDrive", desktop: "Monitor", laptop: "Monitor", server: "Server", vps: "Server", pi: "Cpu", router: "Network", phone: "Smartphone", hosted: "Globe",
};
export const SERVICE_KIND_LABELS: Record<ServiceKind, string> = { "self-hosted": "Self-hosted", project: "Project", dev: "Dev server", infra: "Infrastructure" };
export const PROJECT_STAGES = [
  { key: "code", label: "Code" }, { key: "dev", label: "Dev" }, { key: "deployed", label: "Deployed" }, { key: "data", label: "Data" },
] as const;

export const EMPTY_INFRA: Infra = { mock: false, networks: [], hosts: [], services: [], projects: [] };

export interface Zone {
  network: InfraNetwork | null; // null = hosts whose network is missing or unknown
  /** Hosts drawn inside this zone (it is their first network). */
  hosts: InfraHost[];
  /** Hosts that live elsewhere but are also reachable on this network. */
  members: InfraHost[];
}

/** Group hosts into network zones: drawn in their first network, listed as members of the rest. */
export function placeHosts(infra: Infra): Zone[] {
  const known = new Set(infra.networks.map((n) => n.id));
  const zones: Zone[] = infra.networks.map((network) => ({
    network,
    hosts: infra.hosts.filter((h) => h.networks[0] === network.id),
    members: infra.hosts.filter((h) => h.networks[0] !== network.id && h.networks.includes(network.id)),
  }));
  const orphans = infra.hosts.filter((h) => !h.networks.length || !known.has(h.networks[0]));
  if (orphans.length) zones.push({ network: null, hosts: orphans, members: [] });
  return zones;
}

export function servicesByHost(infra: Infra): Record<string, InfraService[]> {
  const out: Record<string, InfraService[]> = {};
  for (const h of infra.hosts) out[h.id] = [];
  for (const s of infra.services) (out[s.host] ??= []).push(s);
  return out;
}

/** A service's link: its own URL, else nothing (ports alone aren't openable without a host address). */
export function serviceHref(s: Pick<InfraService, "url">): string | undefined {
  return s.url && /^https?:\/\//i.test(s.url) ? s.url : undefined;
}

/** Resolve a project stage value: a host id becomes that host, anything else stays text. */
export function resolveStage(infra: Infra, value?: string): { label: string; host?: InfraHost } | null {
  if (!value?.trim()) return null;
  const host = infra.hosts.find((h) => h.id === value);
  return host ? { label: host.name, host } : { label: value };
}

export function matchesInfra(q: string, ...fields: (string | number | undefined)[]): boolean {
  const ql = q.trim().toLowerCase();
  if (!ql) return true;
  return fields.some((f) => f !== undefined && String(f).toLowerCase().includes(ql));
}

export function infraStats(infra: Infra) {
  return {
    networks: infra.networks.length,
    hosts: infra.hosts.length,
    services: infra.services.length,
    selfHosted: infra.services.filter((s) => s.kind === "self-hosted").length,
    projects: infra.projects.length,
  };
}

export interface InfraRow {
  service: InfraService;
  host?: InfraHost;
  network?: InfraNetwork;
}

/** Flat inventory, sorted by network → host → service name. */
export function inventoryRows(infra: Infra): InfraRow[] {
  const netOrder = new Map(infra.networks.map((n, i) => [n.id, i]));
  const hostOrder = new Map(infra.hosts.map((h, i) => [h.id, i]));
  return infra.services
    .map((service) => {
      const host = infra.hosts.find((h) => h.id === service.host);
      const network = host ? infra.networks.find((n) => n.id === host.networks[0]) : undefined;
      return { service, host, network };
    })
    .sort((a, b) =>
      (netOrder.get(a.network?.id ?? "") ?? 1e9) - (netOrder.get(b.network?.id ?? "") ?? 1e9) ||
      (hostOrder.get(a.host?.id ?? "") ?? 1e9) - (hostOrder.get(b.host?.id ?? "") ?? 1e9) ||
      a.service.name.localeCompare(b.service.name));
}

const NETWORK_KINDS = Object.keys(NETWORK_KIND_LABELS) as NetworkKind[];
const HOST_KINDS = Object.keys(HOST_ICONS) as HostKind[];
const SERVICE_KINDS = Object.keys(SERVICE_KIND_LABELS) as ServiceKind[];
const STATUSES: ServiceStatus[] = ["up", "slow", "down", "unknown"];

/**
 * Check an inventory typed or pasted by the user. Returns the cleaned document
 * (mock cleared) or a list of readable problems. Unknown fields are dropped.
 */
export function validateInfra(input: unknown): { ok: true; infra: Infra } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, errors: ["The inventory must be a JSON object with networks, hosts, services and projects."] };
  const raw = input as Record<string, unknown>;
  const list = (k: string): Record<string, unknown>[] => {
    const v = raw[k] ?? [];
    if (!Array.isArray(v)) { errors.push(`"${k}" must be a list.`); return []; }
    return v.filter((x, i) => {
      const ok = !!x && typeof x === "object" && !Array.isArray(x);
      if (!ok) errors.push(`${k}[${i}] must be an object.`);
      return ok;
    }) as Record<string, unknown>[];
  };
  const str = (o: Record<string, unknown>, k: string) => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string).trim() : undefined);
  const ids = (what: string, items: { id?: string; name?: string }[]) => {
    const seen = new Set<string>();
    items.forEach((it, i) => {
      if (!it.id) errors.push(`${what}[${i}] needs an "id".`);
      else if (seen.has(it.id)) errors.push(`${what} id "${it.id}" is used twice.`);
      else seen.add(it.id);
      if (!it.name) errors.push(`${what}[${i}] needs a "name".`);
    });
    return seen;
  };

  const networks: InfraNetwork[] = list("networks").map((o) => ({
    id: str(o, "id") ?? "", name: str(o, "name") ?? "",
    kind: NETWORK_KINDS.includes(o.kind as NetworkKind) ? (o.kind as NetworkKind) : "lan",
    cidr: str(o, "cidr"), notes: str(o, "notes"),
  }));
  const netIds = ids("networks", networks);

  const hosts: InfraHost[] = list("hosts").map((o) => ({
    id: str(o, "id") ?? "", name: str(o, "name") ?? "",
    kind: HOST_KINDS.includes(o.kind as HostKind) ? (o.kind as HostKind) : "server",
    networks: Array.isArray(o.networks) ? o.networks.filter((n): n is string => typeof n === "string") : [],
    os: str(o, "os"), url: str(o, "url"), notes: str(o, "notes"),
  }));
  const hostIds = ids("hosts", hosts);
  hosts.forEach((h) => h.networks.forEach((n) => { if (!netIds.has(n)) errors.push(`Host "${h.id}" is on network "${n}", which isn't in networks.`); }));

  const services: InfraService[] = list("services").map((o) => {
    const port = typeof o.port === "number" ? o.port : typeof o.port === "string" && o.port.trim() ? Number(o.port) : undefined;
    return {
      id: str(o, "id") ?? "", name: str(o, "name") ?? "", host: str(o, "host") ?? "",
      kind: SERVICE_KINDS.includes(o.kind as ServiceKind) ? (o.kind as ServiceKind) : "self-hosted",
      port, url: str(o, "url"), appId: str(o, "appId"),
      status: STATUSES.includes(o.status as ServiceStatus) ? (o.status as ServiceStatus) : undefined,
      notes: str(o, "notes"),
    };
  });
  ids("services", services);
  services.forEach((s) => {
    if (!hostIds.has(s.host)) errors.push(`Service "${s.id || s.name}" runs on host "${s.host}", which isn't in hosts.`);
    if (s.port !== undefined && (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535)) errors.push(`Service "${s.id || s.name}" has an invalid port.`);
    if (s.url && !/^https?:\/\//i.test(s.url)) errors.push(`Service "${s.id || s.name}" URL must start with http:// or https://.`);
  });

  const projects: InfraProject[] = list("projects").map((o) => ({
    id: str(o, "id") ?? "", name: str(o, "name") ?? "",
    code: str(o, "code"), dev: str(o, "dev"), deployed: str(o, "deployed"), data: str(o, "data"), repo: str(o, "repo"), notes: str(o, "notes"),
  }));
  ids("projects", projects);

  if (errors.length) return { ok: false, errors };
  const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  return { ok: true, infra: { mock: false, networks: networks.map(clean), hosts: hosts.map(clean), services: services.map(clean), projects: projects.map(clean) } };
}

/** JSON shown in the editor: everything except the mock flag. */
export function infraToJson(infra: Infra): string {
  const { networks, hosts, services, projects } = infra;
  return JSON.stringify({ networks, hosts, services, projects }, null, 2);
}
