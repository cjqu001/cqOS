import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Avatars, Bar, DueBadge, PageHead, Panel, Seg } from "../../components/ui";
import { addDays, daysUntil, isoDate, parseDate, rel, shortDate, uid } from "../../core/dates";
import { store, useCollection } from "../../core/store";
import type { Project, ProjectStatus } from "../../core/types";
import { PROJECT_CATEGORIES, needsAttention, projectProgress } from "./util";

type View = "list" | "kanban" | "timeline" | "calendar" | "attention";
const STATUSES: { id: ProjectStatus; label: string }[] = [
  { id: "active", label: "Active" }, { id: "on-hold", label: "On hold" }, { id: "someday", label: "Someday" }, { id: "completed", label: "Completed" },
];

export default function Projects() {
  const [projects, setProjects] = useCollection("projects");
  const [tasks] = useCollection("tasks");
  const [params, setParams] = useSearchParams();
  const view = (params.get("view") as View) || "list";
  const [cat, setCat] = useState("all");
  const [showDone, setShowDone] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const navigate = useNavigate();

  const filtered = projects.filter((p) => (cat === "all" || p.category === cat) && (showDone || view === "kanban" || p.status !== "completed"));
  const categories = Array.from(new Set([...PROJECT_CATEGORIES, ...projects.map((p) => p.category)]));

  const create = () => {
    const p: Project = {
      id: uid("p"), name: "New project", description: "", outcome: "Describe the desired outcome", category: cat === "all" ? "Personal" : cat, status: "active",
      priority: 2, start: rel(0), deadline: rel(30), color: "#0f766e", milestones: [], collaborators: [], emailIds: [], fileIds: [], notes: "",
      activity: [{ at: new Date().toISOString(), who: "You", text: "Created project" }], summary: "", shared: false,
    };
    setProjects((ps) => [...ps, p]);
    navigate(`/projects/${p.id}?edit=1`);
  };

  let body: React.ReactNode;
  if (view === "kanban") {
    body = (
      <div className="kanban">
        {STATUSES.map((s) => (
          <div key={s.id} className={`kanban-col ${over === s.id ? "over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver(null)}
            onDrop={() => { if (drag) store.set("projects", (ps) => ps.map((p) => (p.id === drag ? { ...p, status: s.id } : p))); setDrag(null); setOver(null); }}>
            <div className="row small" style={{ fontWeight: 650, padding: "2px 4px" }}>{s.label}<span className="muted">{filtered.filter((p) => p.status === s.id).length}</span></div>
            {filtered.filter((p) => p.status === s.id).map((p) => (
              <div key={p.id} className="kcard" draggable onDragStart={() => setDrag(p.id)} onDragEnd={() => setDrag(null)} onDoubleClick={() => navigate(`/projects/${p.id}`)}>
                <div className="row"><i className="dot" style={{ background: p.color }} /><Link to={`/projects/${p.id}`} className="grow truncate" style={{ fontWeight: 600, color: "var(--text)" }}>{p.name}</Link></div>
                <div className="tiny muted">{p.category}{p.shared ? " · Shared" : ""}</div>
                <Bar value={projectProgress(p, tasks)} color={p.color} />
                <div className="row"><Avatars ids={p.collaborators} max={3} /><span className="spacer" />{p.deadline && <DueBadge due={p.deadline} />}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  } else if (view === "timeline") {
    const active = filtered.filter((p) => p.deadline);
    const start = addDays(new Date(), -60);
    const span = 180;
    const pct = (d: string) => Math.max(0, Math.min(100, ((parseDate(d).getTime() - start.getTime()) / 86_400_000 / span) * 100));
    const months = Array.from({ length: 7 }, (_, i) => { const d = new Date(start.getFullYear(), start.getMonth() + i, 1); return d; }).filter((d) => d.getTime() >= start.getTime() - 31 * 86_400_000);
    body = (
      <Panel title="Timeline (−60 → +120 days)" icon="Milestone" flush>
        <div className="timeline">
          <div className="tl-row" style={{ borderTop: "none" }}>
            <span />
            <div className="tl-track">{months.map((m) => <span key={m.toISOString()} className="tiny muted" style={{ position: "absolute", left: `${pct(isoDate(m))}%`, top: 8 }}>{m.toLocaleDateString(undefined, { month: "short" })}</span>)}</div>
          </div>
          {active.map((p) => (
            <div key={p.id} className="tl-row">
              <Link to={`/projects/${p.id}`} className="small truncate" style={{ padding: "0 12px", color: "var(--text)", fontWeight: 550 }}>{p.name}</Link>
              <div className="tl-track">
                <div className="tl-today" style={{ left: `${pct(isoDate())}%` }} />
                <div className="tl-bar" style={{ left: `${pct(p.start)}%`, width: `${Math.max(1, pct(p.deadline!) - pct(p.start))}%`, background: p.color, opacity: p.status === "active" ? 0.85 : 0.35 }} title={`${shortDate(p.start)} → ${shortDate(p.deadline!)}`} />
                {p.milestones.map((m) => <div key={m.id} className="tl-ms" style={{ left: `calc(${pct(m.date)}% - 5px)`, background: m.done ? "var(--green)" : "var(--text)" }} title={`${m.title} · ${shortDate(m.date)}${m.done ? " ✓" : ""}`} />)}
              </div>
            </div>
          ))}
        </div>
        <div className="panel-foot"><span className="tl-ms" style={{ position: "static", display: "inline-block", background: "var(--text)" }} /> milestone · <span style={{ width: 10, height: 2, background: "var(--red)", display: "inline-block" }} /> today</div>
      </Panel>
    );
  } else if (view === "calendar") {
    const months = [0, 1, 2].map((i) => new Date(new Date().getFullYear(), new Date().getMonth() + i, 1));
    const items = filtered.flatMap((p) => [...p.milestones.map((m) => ({ date: m.date, label: m.title, p, done: m.done })), ...(p.deadline ? [{ date: p.deadline, label: "Deadline", p, done: false }] : [])]);
    body = (
      <div className="grid cols-3">
        {months.map((m) => {
          const list = items.filter((i) => parseDate(i.date).getMonth() === m.getMonth() && parseDate(i.date).getFullYear() === m.getFullYear()).sort((a, b) => a.date.localeCompare(b.date));
          return (
            <Panel key={m.toISOString()} title={m.toLocaleDateString(undefined, { month: "long", year: "numeric" })} icon="CalendarDays" flush>
              <ul className="list">{list.map((i, k) => (
                <li key={k} className="list-row small" style={{ opacity: i.done ? 0.5 : 1 }}>
                  <span className="num" style={{ width: 28, fontWeight: 650 }}>{parseDate(i.date).getDate()}</span>
                  <i className="dot" style={{ background: i.p.color }} />
                  <span className="grow truncate">{i.label} <span className="muted">· {i.p.name}</span></span>
                </li>))}
              </ul>
              {!list.length && <div className="empty small">No milestones</div>}
            </Panel>
          );
        })}
      </div>
    );
  } else {
    const list = view === "attention" ? filtered.filter((p) => needsAttention(p, tasks).length) : filtered;
    body = (
      <Panel title={view === "attention" ? "Projects requiring attention" : "All projects"} icon="FolderKanban" flush>
        <div style={{ overflowX: "auto" }}>
          <table className="small" style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
            <thead><tr className="tiny muted" style={{ textAlign: "left" }}>{["Project", "Category", "Status", "Next action", "Progress", "Deadline", "Team", ""].map((h) => <th key={h} style={{ padding: "6px 12px", fontWeight: 600 }}>{h}</th>)}</tr></thead>
            <tbody>
              {list.sort((a, b) => a.priority - b.priority).map((p) => {
                const nextA = tasks.find((t) => t.projectId === p.id && t.status === "next");
                const att = needsAttention(p, tasks);
                return (
                  <tr key={p.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "7px 12px" }}><div className="row"><i className="dot" style={{ background: p.color }} /><Link to={`/projects/${p.id}`} style={{ fontWeight: 600, color: "var(--text)" }}>{p.name}</Link>{p.shared && <span className="badge blue">Shared</span>}</div><div className="tiny muted truncate" style={{ maxWidth: 360 }}>{p.outcome}</div></td>
                    <td style={{ padding: "7px 12px" }}>{p.category}</td>
                    <td style={{ padding: "7px 12px" }}><span className={`badge ${p.status === "active" ? "green" : p.status === "completed" ? "" : "amber"}`}>{p.status}</span></td>
                    <td style={{ padding: "7px 12px", maxWidth: 280 }} className="truncate">{nextA ? nextA.title : <span style={{ color: "var(--amber)" }}>None defined</span>}</td>
                    <td style={{ padding: "7px 12px", width: 120 }}><Bar value={projectProgress(p, tasks)} color={p.color} /></td>
                    <td style={{ padding: "7px 12px" }}>{p.deadline ? <DueBadge due={p.deadline} /> : "—"}</td>
                    <td style={{ padding: "7px 12px" }}><Avatars ids={p.collaborators} max={3} /></td>
                    <td style={{ padding: "7px 12px" }}>{att.map((a) => <span key={a} className="badge amber" style={{ marginRight: 4 }}>{a}</span>)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    );
  }

  const active = projects.filter((p) => p.status === "active");
  return (
    <div className="page">
      <PageHead title="Projects" icon="FolderKanban"
        sub={`${active.length} active · ${projects.filter((p) => p.shared).length} shared workspaces · ${projects.filter((p) => needsAttention(p, tasks).length).length} need attention`}
        actions={<button className="btn btn-primary" onClick={create}><Icon name="Plus" size={14} />New project</button>} />
      <div className="grid cols-4" style={{ marginBottom: 12 }}>
        {[
          { l: "Active projects", v: active.length, i: "FolderKanban" },
          { l: "Milestones next 30 days", v: projects.flatMap((p) => p.milestones).filter((m) => !m.done && daysUntil(m.date) >= 0 && daysUntil(m.date) <= 30).length, i: "Milestone" },
          { l: "Without next action", v: active.filter((p) => !tasks.some((t) => t.projectId === p.id && t.status === "next")).length, i: "Compass" },
          { l: "Collaborators", v: new Set(projects.flatMap((p) => p.collaborators)).size, i: "Users" },
        ].map((k) => <div key={k.l} className="panel" style={{ padding: 12 }}><div className="row"><Icon name={k.i} size={16} className="muted" /><div className="kpi"><b>{k.v}</b><span>{k.l}</span></div></div></div>)}
      </div>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <Seg label="Project view" value={view} onChange={(v) => setParams({ view: v })} items={[
          { id: "list", label: "List", icon: "List" }, { id: "kanban", label: "Kanban", icon: "LayoutGrid" }, { id: "timeline", label: "Timeline", icon: "Milestone" },
          { id: "calendar", label: "Calendar", icon: "CalendarDays" }, { id: "attention", label: "Needs attention", icon: "AlertTriangle" },
        ]} />
        <select className="select" style={{ width: 200 }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="all">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        {view !== "kanban" && <label className="check small"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show completed</label>}
      </div>
      {body}
    </div>
  );
}
