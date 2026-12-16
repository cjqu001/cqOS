import { useEffect, useMemo, useRef, useState } from "react";
import { SystemTabs } from "./SystemMap";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Empty, MockBanner, PageHead, Panel, Seg } from "../../components/ui";
import { useOS } from "../../core/os";
import { useCollection } from "../../core/store";
import { checkAppHealth, useBackend } from "../../core/backend";
import {
  EMPTY_INFRA, HOST_ICONS, NETWORK_ICONS, NETWORK_KIND_LABELS, PROJECT_STAGES, SERVICE_KIND_LABELS,
  infraStats, infraToJson, inventoryRows, matchesInfra, placeHosts, resolveStage, serviceHref, servicesByHost, validateInfra,
  type Infra, type InfraHost, type InfraService, type ServiceStatus,
} from "../../core/infra";
import { SEED_INFRA } from "../../data/infrastructure";

type View = "topology" | "projects" | "inventory" | "edit";
type Selection = { kind: "service"; id: string } | { kind: "host"; id: string } | null;

const STATUS_LABEL: Record<ServiceStatus, string> = { up: "Up", slow: "Slow", down: "Down", unknown: "Unknown" };

function StatusDot({ status }: { status: ServiceStatus }) {
  return <i className={`infra-dot s-${status}`} title={STATUS_LABEL[status]} aria-label={STATUS_LABEL[status]} />;
}

export default function Infrastructure() {
  const [params, setParams] = useSearchParams();
  const view = (["topology", "projects", "inventory", "edit"].includes(params.get("view") ?? "") ? params.get("view") : "topology") as View;
  const [infra, setInfra] = useCollection("infra");
  const [apps] = useCollection("apps");
  const os = useOS();
  const backend = useBackend();
  const [q, setQ] = useState("");
  // A selection belongs to the view it was made in (views also change by URL/voice).
  const [picked, setPicked] = useState<{ view: View; sel: Selection }>({ view, sel: null });
  const sel = picked.view === view ? picked.sel : null;
  const setSel = (s: Selection) => setPicked({ view, sel: s });
  const setView = (v: View) => {
    const p = new URLSearchParams(params);
    if (v === "topology") p.delete("view"); else p.set("view", v);
    setParams(p, { replace: true });
  };
  const [live, setLive] = useState<Record<string, ServiceStatus>>({});

  // Live checks only for a real inventory: the example's addresses don't exist.
  useEffect(() => {
    if (infra.mock || !backend.ok) return;
    infra.services.forEach((s) => {
      const href = serviceHref(s);
      if (href) void checkAppHealth(href).then((st) => setLive((m) => ({ ...m, [s.id]: st })));
    });
  }, [infra, backend.ok]);

  const statusOf = (s: InfraService): ServiceStatus => live[s.id] ?? s.status ?? "unknown";
  const stats = infraStats(infra);
  const hostById = (id: string) => infra.hosts.find((h) => h.id === id);

  const openService = (s: InfraService) => {
    const app = s.appId ? apps.find((a) => a.id === s.appId) : undefined;
    if (app && (app.url || app.route)) { os.openApp(app); return; }
    const href = serviceHref(s);
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  };

  const selected = sel?.kind === "service" ? infra.services.find((s) => s.id === sel.id) : undefined;
  const selectedHost = sel?.kind === "host" ? hostById(sel.id) : undefined;

  return (
    <div className="page">
      <SystemTabs />
      <PageHead title="Infrastructure" icon="Server"
        sub={`${stats.networks} networks · ${stats.hosts} machines · ${stats.services} services (${stats.selfHosted} self-hosted) · ${stats.projects} projects`}
        actions={<>
          {infra.mock && <span className="badge amber" title="Synthetic example inventory">Mock</span>}
          <Seg label="View" value={view} onChange={setView} items={[
            { id: "topology", label: "Topology", icon: "Network" }, { id: "projects", label: "By project", icon: "FolderKanban" },
            { id: "inventory", label: "Inventory", icon: "List" }, { id: "edit", label: "Edit", icon: "Pencil" },
          ]} />
        </>} />

      {infra.mock && (
        <MockBanner>Example inventory with made-up machines and ports. Open <b>Edit</b> to replace it with your own networks, machines and services. Your inventory stays on this device and your local backend.</MockBanner>
      )}

      {view !== "edit" && (
        <div className="row wrap" style={{ margin: "10px 0", gap: 12 }}>
          <input className="input" style={{ width: 260 }} placeholder="Filter by name, port, machine…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter infrastructure" />
          <span className="row tiny muted" style={{ gap: 10 }}>
            {(["up", "slow", "down", "unknown"] as ServiceStatus[]).map((s) => <span key={s} className="row" style={{ gap: 4 }}><StatusDot status={s} />{STATUS_LABEL[s]}</span>)}
            <span className="infra-chip k-project" style={{ cursor: "default" }}>project</span>
            <span className="infra-chip k-dev" style={{ cursor: "default" }}>dev</span>
            {!infra.mock && !backend.ok && <span>· Live checks need the local backend</span>}
          </span>
        </div>
      )}

      {view === "edit" ? (
        <InfraEditor infra={infra} onSave={(next) => { setInfra(next); setLive({}); os.toast("Inventory saved"); setView("topology"); }}
          onReset={() => { const prev = infra; setInfra(structuredClone(SEED_INFRA)); setLive({}); os.toast("Restored the example inventory", { label: "Undo", run: () => setInfra(prev) }); }} />
      ) : (
        <div className={`infra-layout ${selected || selectedHost ? "with-detail" : ""}`}>
          <div className="grow" style={{ minWidth: 0 }}>
            {view === "topology" && <Topology infra={infra} q={q} statusOf={statusOf} sel={sel} onSelect={setSel} />}
            {view === "projects" && <ProjectsView infra={infra} q={q} onHost={(id) => setSel({ kind: "host", id })} />}
            {view === "inventory" && <Inventory infra={infra} q={q} statusOf={statusOf} onSelect={setSel} />}
          </div>
          {(selected || selectedHost) && (
            <div className="infra-detail">
              {selected && <ServiceDetail s={selected} infra={infra} status={statusOf(selected)} live={selected.id in live}
                appName={apps.find((a) => a.id === selected.appId)?.name} onHost={(id) => setSel({ kind: "host", id })} onOpen={() => openService(selected)} onClose={() => setSel(null)} />}
              {selectedHost && <HostDetail h={selectedHost} infra={infra} statusOf={statusOf} onService={(id) => setSel({ kind: "service", id })} onClose={() => setSel(null)} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ServiceChip({ s, status, active, onClick }: { s: InfraService; status: ServiceStatus; active: boolean; onClick: () => void }) {
  return (
    <button className={`infra-chip k-${s.kind} ${active ? "active" : ""}`} onClick={onClick} title={`${s.name} — ${SERVICE_KIND_LABELS[s.kind]}${s.port ? ` · port ${s.port}` : ""}`}>
      <StatusDot status={status} />{s.name}{s.port ? <span className="muted">:{s.port}</span> : null}
    </button>
  );
}

export function Topology({ infra, q, statusOf, sel, onSelect }: {
  infra: Infra; q: string; statusOf: (s: InfraService) => ServiceStatus; sel: Selection; onSelect: (s: Selection) => void;
}) {
  const zones = useMemo(() => placeHosts(infra), [infra]);
  const byHost = useMemo(() => servicesByHost(infra), [infra]);
  if (!infra.hosts.length) return <Empty>No machines yet. Open Edit to add your networks, machines and services.</Empty>;
  return (
    <div className="infra-zones">
      {zones.map((z) => {
        const netName = z.network?.name ?? "Unassigned";
        const hosts = z.hosts.filter((h) => matchesInfra(q, h.name, h.os, netName) || (byHost[h.id] ?? []).some((s) => matchesInfra(q, s.name, s.port, s.notes)));
        const members = z.members.filter((h) => matchesInfra(q, h.name, netName));
        if (q && !hosts.length && !members.length) return null;
        const wide = z.hosts.length >= 3;
        return (
          <section key={z.network?.id ?? "_orphans"} className={`infra-zone ${wide ? "wide" : ""}`} aria-label={`${netName} network`}>
            <header className="infra-zone-head">
              <Icon name={z.network ? NETWORK_ICONS[z.network.kind] : "AlertTriangle"} size={15} className="muted" />
              <b>{netName}</b>
              <span className="tiny muted">{z.network ? [NETWORK_KIND_LABELS[z.network.kind], z.network.cidr].filter(Boolean).join(" · ") : "Network missing or unknown"}</span>
            </header>
            {hosts.map((h) => {
              const svcs = (byHost[h.id] ?? []).filter((s) => !q || matchesInfra(q, h.name, h.os, netName) || matchesInfra(q, s.name, s.port, s.notes));
              const also = h.networks.slice(1).map((n) => infra.networks.find((x) => x.id === n)?.name ?? n);
              return (
                <div key={h.id} className={`infra-host ${sel?.kind === "host" && sel.id === h.id ? "active" : ""}`}>
                  <button className="infra-host-head" onClick={() => onSelect({ kind: "host", id: h.id })}>
                    <Icon name={HOST_ICONS[h.kind]} size={14} />
                    <b>{h.name}</b>
                    {also.map((n) => <span key={n} className="badge outline" title={`Also reachable on ${n}`}>{n}</span>)}
                    <span className="tiny muted" style={{ marginLeft: "auto" }}>{h.os}</span>
                  </button>
                  {svcs.length > 0 && (
                    <div className="infra-chips">
                      {svcs.map((s) => <ServiceChip key={s.id} s={s} status={statusOf(s)} active={sel?.kind === "service" && sel.id === s.id} onClick={() => onSelect({ kind: "service", id: s.id })} />)}
                    </div>
                  )}
                </div>
              );
            })}
            {members.length > 0 && (
              <div className="infra-members">
                <span className="tiny muted">{z.hosts.length ? "Also on this network:" : "Machines on this network:"}</span>
                <div className="infra-chips">
                  {members.map((h) => (
                    <button key={h.id} className="infra-chip" onClick={() => onSelect({ kind: "host", id: h.id })}><Icon name={HOST_ICONS[h.kind]} size={12} />{h.name}</button>
                  ))}
                </div>
              </div>
            )}
            {!hosts.length && !members.length && <div className="tiny muted">No machines on this network yet.</div>}
          </section>
        );
      })}
    </div>
  );
}

function ProjectsView({ infra, q, onHost }: { infra: Infra; q: string; onHost: (id: string) => void }) {
  const rows = infra.projects.filter((p) => matchesInfra(q, p.name, ...PROJECT_STAGES.map((st) => resolveStage(infra, p[st.key])?.label)));
  if (!infra.projects.length) return <Empty>No projects yet. Open Edit to say where each project's code, dev server, deployment and data live.</Empty>;
  return (
    <Panel title="Where each project lives" icon="FolderKanban" flush>
      <div style={{ overflowX: "auto" }}>
        <table className="small infra-table">
          <thead><tr><th>Project</th>{PROJECT_STAGES.map((st) => <th key={st.key}>{st.label}</th>)}</tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  <b>{p.name}</b>
                  {p.repo && /^https?:\/\//.test(p.repo) && <a className="tiny" style={{ marginLeft: 6 }} href={p.repo} target="_blank" rel="noreferrer">repo</a>}
                  {p.notes && <div className="tiny muted">{p.notes}</div>}
                </td>
                {PROJECT_STAGES.map((st) => {
                  const r = resolveStage(infra, p[st.key]);
                  return (
                    <td key={st.key}>
                      {!r ? <span className="muted">—</span> : r.host ? (
                        <button className="infra-chip" onClick={() => onHost(r.host!.id)}><Icon name={HOST_ICONS[r.host.kind]} size={12} />{r.label}</button>
                      ) : <span className="infra-chip plain">{r.label}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Inventory({ infra, q, statusOf, onSelect }: { infra: Infra; q: string; statusOf: (s: InfraService) => ServiceStatus; onSelect: (s: Selection) => void }) {
  const rows = inventoryRows(infra).filter((r) => matchesInfra(q, r.service.name, r.service.port, r.service.url, r.host?.name, r.network?.name, r.service.notes));
  if (!infra.services.length) return <Empty>No services yet. Open Edit to add what runs on each machine.</Empty>;
  return (
    <Panel title={`All services (${rows.length})`} icon="List" flush>
      <div style={{ overflowX: "auto" }}>
        <table className="small infra-table">
          <thead><tr><th>Service</th><th>Machine</th><th>Network</th><th>Port</th><th>Kind</th><th>Status</th><th>Address</th></tr></thead>
          <tbody>
            {rows.map(({ service: s, host, network }) => (
              <tr key={s.id} className="clickable" onClick={() => onSelect({ kind: "service", id: s.id })}>
                <td><b>{s.name}</b></td>
                <td>{host?.name ?? <span className="badge red">missing “{s.host}”</span>}</td>
                <td>{network?.name ?? "—"}</td>
                <td className="num">{s.port ?? "—"}</td>
                <td>{SERVICE_KIND_LABELS[s.kind]}</td>
                <td><span className="row" style={{ gap: 5 }}><StatusDot status={statusOf(s)} />{STATUS_LABEL[statusOf(s)]}</span></td>
                <td>{serviceHref(s) ? <a href={serviceHref(s)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{s.url}</a> : <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function ServiceDetail({ s, infra, status, live, appName, onHost, onOpen, onClose }: {
  s: InfraService; infra: Infra; status: ServiceStatus; live: boolean; appName?: string; onHost: (id: string) => void; onOpen: () => void; onClose: () => void;
}) {
  const host = infra.hosts.find((h) => h.id === s.host);
  const network = host ? infra.networks.find((n) => n.id === host.networks[0]) : undefined;
  const projects = infra.projects.filter((p) => p.id === s.id || p.id === s.appId);
  const canOpen = !!appName || !!serviceHref(s);
  return (
    <Panel title={s.name} icon="Server" actions={<button className="icon-btn sm" onClick={onClose} aria-label="Close details"><Icon name="X" size={13} /></button>}>
      <div className="col small">
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="badge outline">{SERVICE_KIND_LABELS[s.kind]}</span>
          <span className="badge"><StatusDot status={status} />{STATUS_LABEL[status]}{live ? " · live" : infra.mock ? " · example" : s.status ? " · manual" : ""}</span>
        </div>
        <dl className="infra-dl">
          <dt>Machine</dt><dd>{host ? <button className="link-btn" onClick={() => onHost(host.id)}>{host.name}</button> : `missing “${s.host}”`}</dd>
          <dt>Network</dt><dd>{network?.name ?? "—"}</dd>
          {s.port && <><dt>Port</dt><dd className="num">{s.port}</dd></>}
          {s.url && <><dt>Address</dt><dd style={{ wordBreak: "break-all" }}>{s.url}</dd></>}
          {appName && <><dt>Launcher</dt><dd>{appName}</dd></>}
          {projects.length > 0 && <><dt>Project</dt><dd>{projects.map((p) => p.name).join(", ")}</dd></>}
        </dl>
        {s.notes && <p className="dim">{s.notes}</p>}
        {canOpen
          ? <button className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }} onClick={onOpen}><Icon name="ExternalLink" size={13} />Open {appName ?? s.name}</button>
          : <p className="tiny muted">Add a URL (or link a launcher app) in Edit to open it from here.</p>}
      </div>
    </Panel>
  );
}

function HostDetail({ h, infra, statusOf, onService, onClose }: {
  h: InfraHost; infra: Infra; statusOf: (s: InfraService) => ServiceStatus; onService: (id: string) => void; onClose: () => void;
}) {
  const svcs = infra.services.filter((s) => s.host === h.id);
  const projects = infra.projects.filter((p) => PROJECT_STAGES.some((st) => p[st.key] === h.id));
  const nets = h.networks.map((n) => infra.networks.find((x) => x.id === n)?.name ?? `${n} (unknown)`);
  return (
    <Panel title={h.name} icon={HOST_ICONS[h.kind]} actions={<button className="icon-btn sm" onClick={onClose} aria-label="Close details"><Icon name="X" size={13} /></button>}>
      <div className="col small">
        <dl className="infra-dl">
          <dt>Type</dt><dd style={{ textTransform: "capitalize" }}>{h.kind}</dd>
          {h.os && <><dt>System</dt><dd>{h.os}</dd></>}
          <dt>Networks</dt><dd>{nets.join(", ") || "—"}</dd>
        </dl>
        {h.notes && <p className="dim">{h.notes}</p>}
        {h.url && /^https?:\/\//.test(h.url) && <a className="btn btn-sm" style={{ alignSelf: "flex-start" }} href={h.url} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={13} />Admin page</a>}
        <div className="tiny muted">Runs {svcs.length} service{svcs.length === 1 ? "" : "s"}</div>
        <div className="infra-chips">{svcs.map((s) => <ServiceChip key={s.id} s={s} status={statusOf(s)} active={false} onClick={() => onService(s.id)} />)}</div>
        {projects.length > 0 && <div className="tiny muted">Used by: {projects.map((p) => p.name).join(", ")}</div>}
      </div>
    </Panel>
  );
}

function InfraEditor({ infra, onSave, onReset }: { infra: Infra; onSave: (i: Infra) => void; onReset: () => void }) {
  const [text, setText] = useState(() => infraToJson(infra));
  const [errors, setErrors] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = () => {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch (e) { setErrors([`That isn't valid JSON: ${(e as Error).message}`]); return; }
    const r = validateInfra(parsed);
    if (!r.ok) { setErrors(r.errors); return; }
    setErrors([]);
    onSave(r.infra);
  };
  const exportJson = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = "cqos-infrastructure.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importFile = async (f?: File) => { if (f) { setText(await f.text()); setErrors([]); } };

  return (
    <div className="infra-edit">
      <Panel title="Your inventory (JSON)" icon="Pencil"
        actions={<>
          <button className="btn btn-sm" onClick={() => fileRef.current?.click()}><Icon name="Upload" size={13} />Import</button>
          <button className="btn btn-sm" onClick={exportJson}><Icon name="Download" size={13} />Export</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importFile(e.target.files?.[0])} />
        </>}>
        <div className="col">
          <textarea className="textarea mono" spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); if (errors.length) setErrors([]); }}
            aria-label="Infrastructure inventory JSON" aria-invalid={errors.length > 0} style={{ minHeight: 460, fontSize: 12 }} />
          {errors.length > 0 && (
            <ul className="infra-errors" role="alert">{errors.slice(0, 12).map((e) => <li key={e}>{e}</li>)}{errors.length > 12 && <li>…and {errors.length - 12} more</li>}</ul>
          )}
          <div className="row wrap">
            <button className="btn btn-primary btn-sm" onClick={save}><Icon name="Check" size={13} />Save inventory</button>
            <button className="btn btn-sm" onClick={() => { setText(infraToJson(EMPTY_INFRA)); setErrors([]); }}>Start blank</button>
            <button className="btn btn-sm btn-ghost" onClick={onReset}>Restore example</button>
          </div>
        </div>
      </Panel>
      <Panel title="How to fill it in" icon="Info">
        <div className="col small dim">
          <p><b>networks</b>: each place machines connect: your home LAN, a VPN like Tailscale, a cloud provider, public hosting. <code>kind</code> is one of lan, vlan, vpn, cloud, public.</p>
          <p><b>hosts</b>: each machine. <code>networks</code> lists network ids. The first is where it's drawn, the rest show as “also on”. <code>kind</code>: nas, desktop, laptop, server, vps, pi, router, phone, hosted.</p>
          <p><b>services</b>: what runs on a machine. <code>host</code> is a host id. Add <code>url</code> (http/https) to open it and get live up/down checks through the local backend. <code>appId</code> links a Launcher tile so voice “open …” works. <code>kind</code>: self-hosted, project, dev, infra.</p>
          <p><b>projects</b>: where each project's <code>code</code>, <code>dev</code>, <code>deployed</code> copy and <code>data</code> live. Use a host id to link the machine, or plain text like “GitHub”.</p>
          <p className="tiny muted">Saved on this device and in your local backend's database (git-ignored), not in the public demo or the repository.</p>
        </div>
      </Panel>
    </div>
  );
}
