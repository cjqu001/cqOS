import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "../../components/Icon";
import { PageHead, Panel, Seg } from "../../components/ui";
import { RouteTabs, SYSTEM_TABS } from "../../components/RouteTabs";
import { useOS } from "../../core/os";
import { useCollection } from "../../core/store";
import { buildSystemGraph, layoutGraph, matchNodes, neighbours, type GLayer, type GNode, type GNodeKind, type Positions } from "../../core/systemGraph";

/** Tab strip shown on top of every System Map view. */
export function SystemTabs() {
  return <RouteTabs tabs={SYSTEM_TABS} />;
}

const W = 1400, H = 900;
const RADIUS: Record<GNodeKind, number> = { core: 26, category: 15, network: 15, host: 12, app: 7, service: 7 };
const KIND_LABEL: Record<GNodeKind, string> = { core: "CQ OS", category: "App category", app: "App", network: "Network", host: "Machine", service: "Service" };

export default function SystemMap() {
  const [apps] = useCollection("apps");
  const [categories] = useCollection("categories");
  const [infra] = useCollection("infra");
  const os = useOS();
  const [layer, setLayer] = useState<GLayer>("all");
  const [q, setQ] = useState("");
  const [selId, setSelId] = useState<string | null>(null);
  const graph = useMemo(() => buildSystemGraph(apps, categories, infra, layer), [apps, categories, infra, layer]);
  const base = useMemo(() => layoutGraph(graph, W, H), [graph]);
  // Nodes the user dragged, per layout, so a new layout starts clean.
  const [moved, setMoved] = useState<{ base: Positions; pos: Positions }>({ base, pos: {} });
  const pos: Positions = moved.base === base ? { ...base, ...moved.pos } : base;
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string | null; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  const hits = matchNodes(graph, q);
  const sel = graph.nodes.find((n) => n.id === selId);
  const near = new Set(sel ? [sel.id, ...neighbours(graph, sel.id)] : []);
  const lit = (id: string) => (q ? hits.has(id) : sel ? near.has(id) : true);
  const byId = (id: string) => graph.nodes.find((n) => n.id === id);

  // Screen -> SVG coordinates (the viewBox scales with the page width).
  const toSvg = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const onDown = (e: RPointerEvent, id: string | null) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = toSvg(e);
    const o = id ? pos[id] : { x: view.x, y: view.y };
    drag.current = { id, sx: p.x, sy: p.y, ox: o.x, oy: o.y, moved: false };
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toSvg(e);
    const dx = p.x - d.sx, dy = p.y - d.sy;
    if (Math.hypot(dx, dy) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.id) {
      const id = d.id;
      setMoved((m) => ({ base, pos: { ...(m.base === base ? m.pos : {}), [id]: { x: d.ox + dx / view.k, y: d.oy + dy / view.k } } }));
    } else setView((v) => ({ ...v, x: d.ox + dx, y: d.oy + dy }));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) setSelId(d.id && d.id !== selId ? d.id : null);
  };
  // Zoom around the pointer. A native listener so the wheel zooms instead of scrolling the page.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W, py = ((e.clientY - r.top) / r.height) * H;
      setView((v) => {
        const k = Math.min(4, Math.max(0.4, v.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const open = (n: GNode) => {
    const app = n.appId ? apps.find((a) => a.id === n.appId) : undefined;
    if (app) os.openApp(app);
    else if (n.url) window.open(n.url, "_blank", "noopener,noreferrer");
  };

  const counts = graph.nodes.reduce<Record<string, number>>((m, n) => ({ ...m, [n.kind]: (m[n.kind] ?? 0) + 1 }), {});

  return (
    <div className="page">
      <SystemTabs />
      <PageHead title="System Map" icon="Network"
        sub={`${counts.app ?? 0} apps · ${counts.host ?? 0} machines · ${counts.network ?? 0} networks · drag nodes, scroll to zoom, click to see connections`}
        actions={<>
          {infra.mock && layer !== "apps" && <span className="badge amber" title="Machines and networks are the synthetic example inventory. Replace it in Infrastructure → Edit.">Mock machines</span>}
          <input className="input" style={{ width: 200 }} placeholder="Find a node…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a node" />
          <Seg label="Show" value={layer} onChange={(l) => { setLayer(l); setSelId(null); }} items={[
            { id: "all", label: "Everything" }, { id: "apps", label: "Apps", icon: "LayoutGrid" }, { id: "machines", label: "Machines", icon: "Server" },
          ]} />
          <button className="btn" onClick={() => { setView({ x: 0, y: 0, k: 1 }); setMoved({ base, pos: {} }); }} title="Reset zoom and node positions"><Icon name="RotateCcw" size={14} />Reset</button>
        </>} />

      <div className="row tiny muted sysmap-legend" style={{ gap: 14, marginBottom: 8 }}>
        {(["core", "category", "app", "network", "host", "service"] as GNodeKind[]).map((k) => (
          <span key={k} className="row" style={{ gap: 5 }}><i className={`sysmap-key k-${k}`} />{KIND_LABEL[k]}</span>
        ))}
        <span className="row" style={{ gap: 5 }}><i className="sysmap-line runs-on" />runs on</span>
      </div>

      <div className={`infra-layout ${sel ? "with-detail" : ""}`}>
        <div className="map-wrap sysmap grow">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="System map: apps, machines and networks"
            onPointerDown={(e) => onDown(e, null)} onPointerMove={onMove} onPointerUp={onUp}>
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              {graph.edges.map((e) => {
                const a = pos[e.from], b = pos[e.to];
                if (!a || !b) return null;
                const on = lit(e.from) && lit(e.to);
                return <line key={`${e.from}>${e.to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`sysmap-edge ${e.kind}`} opacity={on ? 1 : 0.12} />;
              })}
              {graph.nodes.map((n) => {
                const p = pos[n.id];
                const r = RADIUS[n.kind];
                const big = r >= 12;
                return (
                  <g key={n.id} className={`sysmap-node k-${n.kind} ${selId === n.id ? "sel" : ""}`} transform={`translate(${p.x} ${p.y})`}
                    opacity={lit(n.id) ? 1 : 0.18} tabIndex={0} role="button" aria-label={`${KIND_LABEL[n.kind]}: ${n.label}`}
                    onPointerDown={(e) => onDown(e, n.id)}
                    onKeyDown={(e) => { if (e.key === "Enter") setSelId(n.id); if (e.key === "Escape") setSelId(null); }}>
                    <circle className="hit" r={r + 12} />
                    <circle className="dot" r={r} />
                    {n.status && n.status !== "unknown" && <circle className={`sysmap-status s-${n.status}`} r={3.5} cx={r * 0.75} cy={-r * 0.75} />}
                    <text y={r + (big ? 15 : 12)} textAnchor="middle" fontSize={big ? 13 : 11} fontWeight={big ? 650 : 450}>{n.label.length > 22 ? n.label.slice(0, 21) + "…" : n.label}</text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
        {sel && (
          <div className="infra-detail">
            <Panel title={sel.label} icon="Info" actions={<button className="icon-btn sm" onClick={() => setSelId(null)} aria-label="Close"><Icon name="X" size={13} /></button>}>
              <div className="col" style={{ gap: 8 }}>
                <span className="tiny muted">{KIND_LABEL[sel.kind]}{sel.status ? ` · ${sel.status}` : ""}</span>
                {sel.sub && <p className="small" style={{ margin: 0 }}>{sel.sub}</p>}
                {(sel.url || sel.appId) && <button className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => open(sel)}><Icon name="ExternalLink" size={13} />Open</button>}
                <div className="tiny muted" style={{ marginTop: 4 }}>Connected to</div>
                <ul className="list">
                  {neighbours(graph, sel.id).map((id) => byId(id)).filter((n): n is GNode => !!n).map((n) => (
                    <li key={n.id} className="list-row clickable small" onClick={() => setSelId(n.id)}>
                      <i className={`sysmap-key k-${n.kind}`} /><span className="grow">{n.label}</span><span className="tiny muted">{KIND_LABEL[n.kind]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}
