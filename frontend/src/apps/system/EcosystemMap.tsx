import { useMemo, useState } from "react";
import { SystemTabs } from "./SystemMap";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { LifecycleBadge, LifecycleLegend, PageHead, Panel, Seg } from "../../components/ui";
import { ECOSYSTEM, type EcoBranch, type EcoNode } from "../../data/ecosystem";
import type { Lifecycle } from "../../core/types";

const W = 1600, H = 1200, CX = W / 2, CY = H / 2;
const PILL_W = 172, PILL_H = 26, GAP = 5;
const LC_VAR: Record<Lifecycle, string> = {
  existing: "var(--lc-existing)", phase1: "var(--lc-phase1)", future: "var(--lc-future)", external: "var(--lc-external)", infrastructure: "var(--lc-infrastructure)",
};

interface Layout {
  b: EcoBranch;
  bx: number; by: number;
  left: boolean;
  nodes: { n: EcoNode; x: number; y: number }[];
}

export function layoutMap(): Layout[] {
  const n = ECOSYSTEM.length;
  return ECOSYSTEM.map((b, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const bx = CX + Math.cos(a) * 375;
    const by = CY + Math.sin(a) * 300;
    const left = Math.cos(a) < -0.05;
    const center = Math.abs(Math.cos(a)) <= 0.05;
    const sx = CX + Math.cos(a) * 590;
    const sy = CY + Math.sin(a) * 462;
    const total = b.nodes.length * (PILL_H + GAP) - GAP;
    const nodes = b.nodes.map((node, k) => {
      const y = sy - total / 2 + k * (PILL_H + GAP);
      const x = center ? sx - PILL_W / 2 : left ? sx - PILL_W : sx;
      return { n: node, x, y };
    });
    return { b, bx, by, left, nodes };
  });
}

export function MindMap({ focus, filter, onSelect, selected }: { focus?: string; filter?: Lifecycle | "all"; onSelect?: (b: EcoBranch, n?: EcoNode) => void; selected?: string }) {
  const layout = useMemo(layoutMap, []);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="CQ OS ecosystem mind map" style={{ fontFamily: "var(--font)" }}>
      <defs>
        <radialGradient id="cg" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="var(--accent)" stopOpacity="0.16" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx={CX} cy={CY} r={260} fill="url(#cg)" />
      {layout.map(({ b, bx, by, nodes, left }) => {
        const dim = focus && focus !== b.id;
        return (
          <g key={b.id} opacity={dim ? 0.18 : 1} style={{ transition: "opacity .2s" }}>
            <line x1={CX} y1={CY} x2={bx} y2={by} stroke="var(--border-strong)" strokeWidth={2} />
            {nodes.map(({ n, x, y }) => {
              const ax = left ? x + PILL_W : x;
              const ay = y + PILL_H / 2;
              const midX = (bx + ax) / 2;
              const off = filter && filter !== "all" && n.lc !== filter;
              const sel = selected === `${b.id}:${n.name}`;
              return (
                <g key={n.name} opacity={off ? 0.2 : 1}>
                  <path d={`M${bx},${by} C${midX},${by} ${midX},${ay} ${ax},${ay}`} fill="none" stroke={LC_VAR[n.lc]} strokeOpacity={0.45} strokeWidth={1.4} />
                  <g className="map-node" tabIndex={0} role="button" aria-label={`${n.name}: ${n.desc}`}
                    onClick={() => onSelect?.(b, n)} onKeyDown={(e) => e.key === "Enter" && onSelect?.(b, n)}>
                    <rect x={x} y={y} width={PILL_W} height={PILL_H} rx={12} fill="var(--surface)" stroke={LC_VAR[n.lc]} strokeWidth={sel ? 3 : 1.5} strokeDasharray={n.lc === "future" ? "4 3" : undefined} />
                    <circle cx={x + 13} cy={ay} r={4.5} fill={LC_VAR[n.lc]} />
                    <text x={x + 24} y={ay + 4.5} fontSize={13.5} fill="var(--text)">{n.name.length > 20 ? n.name.slice(0, 19) + "…" : n.name}</text>
                  </g>
                </g>
              );
            })}
            <g className="map-node" tabIndex={0} role="button" aria-label={`${b.name} branch, ${b.nodes.length} applications`} onClick={() => onSelect?.(b)} onKeyDown={(e) => e.key === "Enter" && onSelect?.(b)}>
              <rect x={bx - 92} y={by - 23} width={184} height={46} rx={10} fill="var(--surface)" stroke={focus === b.id ? "var(--accent)" : "var(--text-2)"} strokeWidth={focus === b.id ? 3 : 1.6} />
              <text x={bx} y={by + 5} textAnchor="middle" fontSize={16} fontWeight={650} fill="var(--text)">{b.name}</text>
            </g>
          </g>
        );
      })}
      <g>
        <circle cx={CX} cy={CY} r={78} fill="var(--accent)" />
        <text x={CX} y={CY + 2} textAnchor="middle" fontSize={34} fontWeight={760} fill="var(--on-accent)">CQ OS</text>
        <text x={CX} y={CY + 26} textAnchor="middle" fontSize={12.5} fill="var(--on-accent)" opacity={0.85}>command center</text>
      </g>
    </svg>
  );
}

export default function EcosystemMap() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const focus = params.get("branch") ?? undefined;
  const [filter, setFilter] = useState<Lifecycle | "all">("all");
  const [sel, setSel] = useState<{ b: EcoBranch; n?: EcoNode } | null>(null);
  const counts = ECOSYSTEM.flatMap((b) => b.nodes).reduce<Record<string, number>>((m, n) => ({ ...m, [n.lc]: (m[n.lc] ?? 0) + 1 }), {});
  const branch = sel?.b ?? ECOSYSTEM.find((b) => b.id === focus);

  return (
    <div className="page">
      <SystemTabs />
      <PageHead title="Ecosystem Map" icon="Network" sub={`${ECOSYSTEM.length} branches · ${ECOSYSTEM.reduce((n, b) => n + b.nodes.length, 0)} applications and services. Click a branch to focus it, click an app for details.`}
        actions={<Seg label="Filter" value={filter} onChange={setFilter} items={[{ id: "all", label: "All" }, { id: "existing", label: `Existing ${counts.existing ?? 0}` }, { id: "phase1", label: `Phase 1 ${counts.phase1 ?? 0}` }, { id: "future", label: `Future ${counts.future ?? 0}` }, { id: "external", label: `External ${counts.external ?? 0}` }]} />} />
      <div style={{ marginBottom: 10 }}><LifecycleLegend /></div>
      <div className="map-wrap">
        <MindMap focus={focus} filter={filter} selected={sel?.n ? `${sel.b.id}:${sel.n.name}` : undefined}
          onSelect={(b, n) => { setSel({ b, n }); if (!n) setParams(focus === b.id ? {} : { branch: b.id }); }} />
        {focus && <button className="btn btn-sm" style={{ position: "absolute", top: 10, left: 10 }} onClick={() => setParams({})}><Icon name="X" size={13} />Clear focus</button>}
        <div className="col map-detail" style={{ gap: "var(--gap)" }}>
          {sel?.n ? (
            <Panel title={sel.n.name} icon="Info" actions={<button className="icon-btn sm" onClick={() => setSel(null)} aria-label="Close"><Icon name="X" size={13} /></button>}>
              <div className="col">
                <LifecycleBadge lc={sel.n.lc} />
                <p className="small">{sel.n.desc}</p>
                <div className="tiny muted">Branch: {sel.b.name}</div>
                {sel.n.to && <button className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => navigate(sel.n!.to!)}><Icon name="ArrowRight" size={13} />Open demo screen</button>}
              </div>
            </Panel>
          ) : !branch && (
            <Panel title="How to read this map" icon="Info"><p className="small dim">Solid outlines exist or are built in Phase 1; dashed outlines are future work. Colours match the legend used in every CQ OS diagram, the PDF design book and the README.</p></Panel>
          )}
          {branch && (
            <Panel title={`${branch.name} — submap`} icon={branch.icon} flush actions={branch.to && <Link className="btn btn-sm" to={branch.to}>Open</Link>}>
              <ul className="list">
                {branch.nodes.map((n) => (
                  <li key={n.name} className="list-row clickable small" onClick={() => setSel({ b: branch, n })}>
                    <i className={`lc-dot lc-${n.lc}`} /><div className="grow"><div style={{ fontWeight: 550 }}>{n.name}</div><div className="tiny muted">{n.desc}</div></div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
