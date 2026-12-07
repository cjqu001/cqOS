import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Avatars, Bar, DueBadge, PageHead, Panel, Seg } from "../../components/ui";
import { addDays, daysUntil, isoDate, parseDate, rel, shortDate, uid } from "../../core/dates";
import { store, useCollection } from "../../core/store";
import type { ProjectSort, ProjectStatus } from "../../core/types";
import { ProjectCards } from "./ProjectCards";
import {
  PROJECT_CATEGORIES, PROJECT_SORTS, applyImport, exportProjects, matchesProjectSearch, needsAttention, newProject, parseProjectImport,
  projectProgress, sortProjects, type ImportResult,
} from "./util";

type View = "cards" | "list" | "kanban" | "timeline" | "calendar" | "attention";
const VIEWS: View[] = ["cards", "list", "kanban", "timeline", "calendar", "attention"];
const STATUSES: { id: ProjectStatus; label: string }[] = [
  { id: "active", label: "Active" }, { id: "on-hold", label: "On hold" }, { id: "someday", label: "Someday" }, { id: "completed", label: "Completed" },
];

export default function Projects() {
  const [projects, setProjects] = useCollection("projects");
  const [tasks] = useCollection("tasks");
  const [settings, setSettings] = useCollection("settings");
  const [params, setParams] = useSearchParams();
  const asView = (v: string | null | undefined) => (VIEWS.includes(v as View) ? (v as View) : undefined);
  const view = asView(params.get("view")) ?? asView(settings.projectView) ?? "cards";
  const setView = (v: View) => { setParams({ view: v }); setSettings((s) => ({ ...s, projectView: v })); };
  const sort: ProjectSort = settings.projectSort ?? "custom";
  const setSort = (v: ProjectSort) => setSettings((s) => ({ ...s, projectSort: v }));
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("all");
  const [showDone, setShowDone] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [groups] = useCollection("projectGroups");
  const minimal = !!settings.projectsMinimal;
  const [controlsOpen, setControlsOpen] = useState(false);
  const [editLayout, setEditLayout] = useState(false);
  const showControls = !minimal || controlsOpen;
  const filtersOn = !!query.trim() || cat !== "all" || showArchived || showDone;
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, setPending] = useState<ImportResult | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const filtered = sortProjects(projects.filter((p) =>
    (cat === "all" || p.category === cat)
    && (showDone || view === "kanban" || p.status !== "completed")
    && (showArchived || p.status !== "archived")
    && matchesProjectSearch(p, tasks, query)), tasks, sort);
  const archivedCount = projects.filter((p) => p.status === "archived").length;

  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(exportProjects(filtered, tasks, groups), null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `cq-os-projects-${isoDate()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice({ ok: true, text: `Exported ${filtered.length} project${filtered.length === 1 ? "" : "s"} with their tasks.` });
  };
  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPending(parseProjectImport(JSON.parse(await f.text())));
      setConfirmReplace(false);
      setNotice(null);
    } catch (e) {
      setPending(null);
      setNotice({ ok: false, text: `Couldn't import ${f.name}: ${e instanceof SyntaxError ? "it isn't valid JSON." : (e as Error).message}` });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const runImport = (mode: "merge" | "replace") => {
    if (!pending) return;
    const r = applyImport(store.get("projects"), store.get("tasks"), pending, mode, store.get("projectGroups"), () => uid("g"));
    store.set("projectGroups", () => r.groups);
    store.set("tasks", () => r.tasks);
    store.set("projects", () => r.projects);
    setNotice({ ok: true, text: `Imported ${pending.projects.length} project${pending.projects.length === 1 ? "" : "s"} and ${pending.tasks.length} task${pending.tasks.length === 1 ? "" : "s"} (${mode === "merge" ? "merged" : "replaced all"}).` });
    setPending(null);
    setConfirmReplace(false);
  };
  const categories = Array.from(new Set([...PROJECT_CATEGORIES, ...projects.map((p) => p.category)]));

  const create = () => {
    const minOrder = Math.min(0, ...projects.map((p, i) => p.order ?? i));
    const p = newProject({ id: uid("p"), outcome: "Describe the desired outcome", category: cat === "all" ? "Personal" : cat, start: rel(0), deadline: rel(30), order: minOrder - 1 });
    setProjects((ps) => [...ps, p]);
    navigate(`/projects/${p.id}?edit=1`);
  };

  let body: React.ReactNode;
  if (view === "cards") {
    body = <ProjectCards projects={filtered} tasks={tasks} groups={groups} query={query} sort={sort} onSortCustom={() => setSort("custom")} minimal={minimal} editLayout={editLayout} onDoneLayout={() => setEditLayout(false)} />;
  } else if (view === "kanban") {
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
              {list.map((p) => {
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
        sub={minimal ? undefined : `${active.length} active · ${projects.filter((p) => p.shared).length} shared workspaces · ${projects.filter((p) => needsAttention(p, tasks).length).length} need attention`}
        actions={<>
          {minimal && (
            <button className={`btn btn-ghost${controlsOpen ? " on" : ""}`} aria-expanded={controlsOpen} onClick={() => setControlsOpen((v) => !v)} title="Show or hide views, filters, order, import and export">
              <Icon name={controlsOpen ? "ChevronDown" : "ChevronRight"} size={14} />Controls{!controlsOpen && filtersOn ? " · filtered" : ""}
            </button>
          )}
          <button className={`btn btn-ghost${minimal ? " on" : ""}`} aria-pressed={minimal} onClick={() => { setSettings((s) => ({ ...s, projectsMinimal: !minimal })); setControlsOpen(false); }}
            title={minimal ? "Show stats, toolbar and side panel again" : "Hide stats, toolbar and side panel"}>
            <Icon name={minimal ? "LayoutDashboard" : "Minimize2"} size={14} />{minimal ? "Full view" : "Minimal"}
          </button>
          {view === "cards" && (
            <button className={`btn btn-ghost${editLayout ? " on" : ""}`} aria-pressed={editLayout} title="Card sizes, pins, columns and drag handles"
              onClick={() => { if (!editLayout) setSort("custom"); setEditLayout((v) => !v); }}>
              <Icon name="LayoutDashboard" size={14} />{editLayout ? "Done editing" : "Edit layout"}
            </button>
          )}
          <button className="btn btn-primary" onClick={create}><Icon name="Plus" size={14} />New project</button>
        </>} />
      {!minimal && <div className="grid cols-4" style={{ marginBottom: 12 }}>
        {[
          { l: "Active projects", v: active.length, i: "FolderKanban" },
          { l: "Milestones next 30 days", v: projects.flatMap((p) => p.milestones).filter((m) => !m.done && daysUntil(m.date) >= 0 && daysUntil(m.date) <= 30).length, i: "Milestone" },
          { l: "Without next action", v: active.filter((p) => !tasks.some((t) => t.projectId === p.id && t.status === "next")).length, i: "Compass" },
          { l: "Collaborators", v: new Set(projects.flatMap((p) => p.collaborators)).size, i: "Users" },
        ].map((k) => <div key={k.l} className="panel" style={{ padding: 12 }}><div className="row"><Icon name={k.i} size={16} className="muted" /><div className="kpi"><b>{k.v}</b><span>{k.l}</span></div></div></div>)}
      </div>}
      {showControls && <div className="row wrap" style={{ marginBottom: 12 }}>
        <Seg label="Project view" value={view} onChange={setView} items={[
          { id: "cards", label: "Cards", icon: "LayoutDashboard" }, { id: "list", label: "List", icon: "List" }, { id: "kanban", label: "Kanban", icon: "LayoutGrid" }, { id: "timeline", label: "Timeline", icon: "Milestone" },
          { id: "calendar", label: "Calendar", icon: "CalendarDays" }, { id: "attention", label: "Needs attention", icon: "AlertTriangle" },
        ]} />
        <select className="select" style={{ width: 200 }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="all">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        {view !== "kanban" && <label className="check small"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show completed</label>}
        <input className="input grow" style={{ minWidth: 160, maxWidth: 360 }} type="search" placeholder="Search projects and tasks…" aria-label="Search projects" value={query} onChange={(e) => setQuery(e.target.value)} />
        {view !== "kanban" && (
          <label className="check small" title={view === "calendar" || view === "timeline" ? "Order applies to Cards and List" : undefined}>
            Order
            <select className="select" style={{ width: 130 }} value={sort} onChange={(e) => setSort(e.target.value as ProjectSort)} aria-label="Order projects by">
              {PROJECT_SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        )}
        <label className="check small"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Show archived{archivedCount ? ` (${archivedCount})` : ""}</label>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn" onClick={() => fileRef.current?.click()} title="Import a CQ OS or Project Manager JSON backup"><Icon name="Upload" size={14} />Import</button>
          <button className="btn" onClick={exportJson} title="Download the visible projects and their tasks as JSON"><Icon name="Download" size={14} />Export</button>
        </span>
      </div>}
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => pickFile(e.target.files?.[0])} aria-label="Import file" />
      {notice && (
        <div className={`confirm-strip import-panel${notice.ok ? " ok" : ""}`} role="status">
          <span className="grow">{notice.text}</span>
          <button className="icon-btn sm" onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="X" size={14} /></button>
        </div>
      )}
      {pending && (
        <Panel title={`Import from ${pending.format} backup`} icon="Upload" className="import-panel">
          <p className="small" style={{ marginTop: 0 }}>
            Found <b>{pending.projects.length}</b> project{pending.projects.length === 1 ? "" : "s"} with <b>{pending.tasks.length}</b> task{pending.tasks.length === 1 ? "" : "s"}
            {" "}({pending.projects.filter((p) => projects.some((x) => x.id === p.id)).length} already here).
          </p>
          <ul className="tiny muted" style={{ margin: "0 0 10px", paddingLeft: 18 }}>
            <li><b>Merge</b> adds new projects and updates ones that are already here. Nothing else changes.</li>
            <li><b>Replace all</b> makes this file your whole project list. Projects not in it are removed and their tasks go to Trash.</li>
          </ul>
          {confirmReplace
            ? <div className="confirm-strip">
                <span className="grow">Replace all {projects.length} current projects? Export them first if you might want them back.</span>
                <button className="btn" onClick={() => setConfirmReplace(false)} autoFocus>Back</button>
                <button className="btn btn-danger" onClick={() => runImport("replace")}>Replace all</button>
              </div>
            : <div className="row">
                <button className="btn btn-primary" onClick={() => runImport("merge")}>Merge</button>
                <button className="btn btn-danger" onClick={() => setConfirmReplace(true)}>Replace all…</button>
                <button className="btn btn-ghost" onClick={() => setPending(null)}>Cancel</button>
              </div>}
        </Panel>
      )}
      {body}
    </div>
  );
}
