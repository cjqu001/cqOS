import { Icon } from "../../components/Icon";
import { PageHead, Panel } from "../../components/ui";
import { CHANGELOG, PHASES, type ItemStatus } from "../../data/roadmap";

const STATUS: Record<ItemStatus, { label: string; color: string; icon: string }> = {
  done: { label: "Completed", color: "var(--green)", icon: "CheckCircle2" },
  "in-progress": { label: "In progress", color: "var(--amber)", icon: "Clock" },
  planned: { label: "Planned", color: "var(--slate)", icon: "Circle" },
  blocked: { label: "Blocked — needs input", color: "var(--red)", icon: "AlertTriangle" },
};

function wrap2(t: string, max: number): string[] {
  if (t.length <= max) return [t];
  const words = t.split(" ");
  let a = "";
  while (words.length && (a + " " + words[0]).trim().length <= max) a = (a + " " + words.shift()).trim();
  let b = words.join(" ");
  if (!a) { a = t.slice(0, max); b = t.slice(max); }
  if (b.length > max) b = b.slice(0, max - 1) + "…";
  return [a, b];
}

export function RoadmapDiagram() {
  const rowH = 58, labelW = 300, w = 1700;
  const h = 40 + PHASES.length * rowH + 20;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} data-diagram="roadmap" role="img" aria-label="Development roadmap" style={{ width: "100%", height: "auto", fontFamily: "var(--font)" }}>
      <rect width={w} height={h} fill="var(--surface)" />
      {PHASES.map((p, i) => {
        const y = 30 + i * rowH;
        const cell = (w - labelW - 20) / Math.max(...PHASES.map((x) => x.items.length));
        return (
          <g key={p.id}>
            <rect x={10} y={y} width={labelW - 20} height={rowH - 8} rx={8} fill={p.color} opacity={0.14} />
            <rect x={10} y={y} width={6} height={rowH - 8} rx={3} fill={p.color} />
            <text x={26} y={y + 17} fontSize={13} fontWeight={680} fill="var(--text)">{p.name.replace(/ — .*/, "")}</text>
            <text x={26} y={y + 32} fontSize={10.5} fill="var(--text-3)">{p.theme}</text>
            {p.items.map((it, k) => {
              const x = labelW + k * cell;
              const c = STATUS[it.s].color;
              return (
                <g key={k}>
                  <rect x={x} y={y + 2} width={cell - 6} height={rowH - 12} rx={6} fill={`color-mix(in srgb, ${c} 12%, var(--surface))`} stroke={c} strokeWidth={1.3} strokeDasharray={it.s === "planned" ? "4 3" : undefined} />
                  {wrap2(it.t, Math.floor((cell - 14) / 6.2)).map((ln, j, arr) => (
                    <text key={j} x={x + 8} y={y + rowH / 2 + (arr.length === 1 ? 1 : j === 0 ? -6 : 8)} fontSize={11} fill="var(--text)">{ln}</text>
                  ))}
                </g>
              );
            })}
          </g>
        );
      })}
      <g transform={`translate(${labelW}, 12)`}>
        {(Object.keys(STATUS) as ItemStatus[]).map((s, i) => (
          <g key={s} transform={`translate(${i * 190}, 0)`}><rect width={12} height={12} rx={3} fill={STATUS[s].color} /><text x={18} y={10.5} fontSize={11} fill="var(--text-2)">{STATUS[s].label}</text></g>
        ))}
      </g>
    </svg>
  );
}

export default function Roadmap() {
  const all = PHASES.flatMap((p) => p.items);
  const count = (s: ItemStatus) => all.filter((i) => i.s === s).length;
  return (
    <div className="page">
      <PageHead title="Development Roadmap" icon="Milestone"
        sub={<>v{__CQ_VERSION__} · commit <code>{__CQ_COMMIT__}</code> · built {__CQ_BUILD_DATE__} · {count("done")} completed · {count("in-progress")} in progress · {count("blocked")} blocked · {count("planned")} planned</>} />
      <Panel title="Visual roadmap" icon="Milestone"><div style={{ overflowX: "auto" }}><div style={{ minWidth: 1100 }}><RoadmapDiagram /></div></div></Panel>
      <div className="grid cols-3" style={{ marginTop: 12 }}>
        {PHASES.map((p) => (
          <Panel key={p.id} title={p.name} icon="Flag" flush>
            <ul className="list">
              {p.items.map((it) => (
                <li key={it.t} className="list-row small" style={{ alignItems: "flex-start" }}>
                  <Icon name={STATUS[it.s].icon} size={14} className="" />
                  <div className="grow"><div>{it.t}</div>{it.note && <div className="tiny muted">{it.note}</div>}</div>
                  <span className="tiny" style={{ color: STATUS[it.s].color, fontWeight: 600 }}>{STATUS[it.s].label.split(" —")[0]}</span>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
      <Panel title="Changelog" icon="List" style={{ marginTop: 12 }}>
        {CHANGELOG.map((c) => (
          <div key={c.version}><b>v{c.version}</b> <span className="muted small">{c.date}</span>
            <ul className="small" style={{ margin: "6px 0 0", paddingLeft: 18, lineHeight: 1.7 }}>{c.items.map((i) => <li key={i}>{i}</li>)}</ul></div>
        ))}
      </Panel>
    </div>
  );
}
