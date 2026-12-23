import { useState } from "react";
import { RouteTabs, WORK_TABS } from "../../components/RouteTabs";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { TopbarActions } from "../../components/TopbarActions";
import { Avatars, Bar, DueBadge, Panel } from "../../components/ui";
import { addDays, isoDate, parseDate, rel, shortDate, uid } from "../../core/dates";
import { store, useCollection } from "../../core/store";
import type { ProjectSort, ProjectStatus } from "../../core/types";
import { ProjectBackup } from "./ProjectBackup";
import { ProjectCards } from "./ProjectCards";
import { ProjectLog, type ProjectSelection } from "./ProjectLog";
import { archiveProject, deleteProjects, needsAttention, newProject, projectProgress, sortProjects } from "./util";

type View = "log" | "cards" | "list" | "kanban" | "timeline" | "calendar" | "attention";
const VIEWS: View[] = ["log", "cards", "list", "kanban", "timeline", "calendar", "attention"];
/** Views whose projects can be ticked for bulk delete/archive. */
const SELECTABLE: View[] = ["log", "cards", "list", "attention"];
const STATUSES: { id: ProjectStatus; label: string }[] = [
  { id: "active", label: "Active" }, { id: "on-hold", label: "On hold" }, { id: "someday", label: "Someday" }, { id: "completed", label: "Completed" },
];

export default function Projects() {
  const [projects, setProjects] = useCollection("projects");
  const [tasks] = useCollection("tasks");
  const [settings, setSettings] = useCollection("settings");
  const [params, setParams] = useSearchParams();
  // "Export projects" / "Import projects" commands open the backup panel.
  const backup = params.get("backup");
  const closeBackup = () => setParams((p) => { const n = new URLSearchParams(p); n.delete("backup"); return n; }, { replace: true });
  const asView = (v: string | null | undefined) => (VIEWS.includes(v as View) ? (v as View) : undefined);
  const view = asView(params.get("view")) ?? asView(settings.projectsView) ?? "log";
  const sort: ProjectSort = settings.projectSort ?? "custom";
  const setSort = (v: ProjectSort) => setSettings((s) => ({ ...s, projectSort: v }));
  const [groups] = useCollection("projectGroups");
  const isLog = view === "log";
  // The rapid log is minimal by design.
  const minimal = isLog || !!settings.projectsMinimal;
  const [editLayout, setEditLayout] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const navigate = useNavigate();
  // Multi-select: tick projects, then delete or archive them together without opening each one.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const canSelect = SELECTABLE.includes(view);
  const stopSelecting = () => { setSelecting(false); setPicked(new Set()); setConfirmBulk(false); };

  // Completed projects show only on the Kanban board; archived ones never do.
  const filtered = sortProjects(projects.filter((p) =>
    (view === "kanban" || p.status !== "completed") && p.status !== "archived"), tasks, sort);
  // Only count ticks on projects still on screen.
  const chosen = filtered.filter((p) => picked.has(p.id));
  const select: ProjectSelection | undefined = selecting && canSelect ? {
    ids: picked,
    toggle: (id) => { setConfirmBulk(false); setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); },
  } : undefined;
  const chosenTasks = tasks.filter((t) => t.projectId && t.status !== "trash" && chosen.some((p) => p.id === t.projectId)).length;
  const bulkDelete = () => {
    const r = deleteProjects(store.get("projects"), store.get("tasks"), chosen.map((p) => p.id));
    store.set("tasks", () => r.tasks);
    store.set("projects", () => r.projects);
    setNotice({ ok: true, text: `Deleted ${chosen.length} project${chosen.length === 1 ? "" : "s"}${chosenTasks ? `; ${chosenTasks} task${chosenTasks === 1 ? "" : "s"} moved to Trash` : ""}.` });
    stopSelecting();
  };
  const bulkArchive = () => {
    const ids = new Set(chosen.map((p) => p.id));
    store.set("projects", (ps) => ps.map((p) => (ids.has(p.id) && p.status !== "archived" ? archiveProject(p) : p)));
    setNotice({ ok: true, text: `Archived ${ids.size} project${ids.size === 1 ? "" : "s"}.` });
    stopSelecting();
  };

  const create = () => {
    const minOrder = Math.min(0, ...projects.map((p, i) => p.order ?? i));
    const p = newProject({ id: uid("p"), outcome: "Describe the desired outcome", category: "Personal", start: rel(0), deadline: rel(30), order: minOrder - 1 });
    setProjects((ps) => [...ps, p]);
    navigate(`/projects/${p.id}?edit=1`);
  };

  let body: React.ReactNode;
  if (isLog) {
    body = <ProjectLog projects={filtered} tasks={tasks} groups={groups} query="" onNewProject={create} select={select} />;
  } else if (view === "cards") {
    body = <ProjectCards projects={filtered} tasks={tasks} groups={groups} query="" sort={sort} onSortCustom={() => setSort("custom")} minimal={minimal} editLayout={editLayout} onDoneLayout={() => setEditLayout(false)} select={select} />;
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
            <thead><tr className="tiny muted" style={{ textAlign: "left" }}>{select && <th style={{ width: 32 }} />}{["Project", "Category", "Status", "Next action", "Progress", "Deadline", "Team", ""].map((h) => <th key={h} style={{ padding: "6px 12px", fontWeight: 600 }}>{h}</th>)}</tr></thead>
            <tbody>
              {list.map((p) => {
                const nextA = tasks.find((t) => t.projectId === p.id && t.status === "next");
                const att = needsAttention(p, tasks);
                return (
                  <tr key={p.id} style={{ borderTop: "1px solid var(--border)" }} className={select?.ids.has(p.id) ? "selected" : undefined}>
                    {select && <td style={{ padding: "7px 0 7px 12px" }}><input type="checkbox" className="select-box" checked={select.ids.has(p.id)} onChange={() => select.toggle(p.id)} aria-label={`Select ${p.name}`} /></td>}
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

  return (
    <div className="page">
      <RouteTabs tabs={WORK_TABS} />
      <h1 className="sr-only">Projects</h1>
      <TopbarActions>
        {!isLog && <button className={`btn btn-ghost${minimal ? " on" : ""}`} aria-pressed={minimal} onClick={() => setSettings((s) => ({ ...s, projectsMinimal: !minimal }))}
          title={minimal ? "Show card notes, progress and the side panel again" : "Hide card notes, progress and the side panel"}>
          <Icon name={minimal ? "LayoutDashboard" : "Minimize2"} size={14} /><span className="act-label">{minimal ? "Full view" : "Minimal"}</span>
        </button>}
        {view === "cards" && (
          <button className={`btn btn-ghost${editLayout ? " on" : ""}`} aria-pressed={editLayout} title="Card sizes, pins, columns and drag handles"
            onClick={() => { if (!editLayout) setSort("custom"); setEditLayout((v) => !v); }}>
            <Icon name="LayoutDashboard" size={14} /><span className="act-label">{editLayout ? "Done editing" : "Edit layout"}</span>
          </button>
        )}
        {(view === "cards" || isLog) && (
          <button className={`btn btn-ghost tasks-col-btn${settings.mindDumpCollapsed ? "" : " on"}`} aria-pressed={!settings.mindDumpCollapsed}
            title={settings.mindDumpCollapsed ? "Show the Tasks column on the right" : "Hide the Tasks column"}
            onClick={() => setSettings((s) => ({ ...s, mindDumpCollapsed: s.mindDumpCollapsed ? undefined : true }))}>
            <Icon name={settings.mindDumpCollapsed ? "PanelRightOpen" : "PanelRightClose"} size={14} /><span className="act-label">Tasks</span>
          </button>
        )}
        {canSelect && (
          <button className={`btn btn-ghost${selecting ? " on" : ""}`} aria-pressed={selecting} title="Tick several projects, then delete or archive them"
            onClick={() => (selecting ? stopSelecting() : (setSelecting(true), setEditLayout(false)))}>
            <Icon name="ListChecks" size={14} /><span className="act-label">{selecting ? "Done selecting" : "Select"}</span>
          </button>
        )}
        <button className="btn btn-primary" onClick={create} title="New project"><Icon name="Plus" size={14} /><span className="act-label">New project</span></button>
      </TopbarActions>
      {(backup === "export" || backup === "import") && <ProjectBackup key={backup} mode={backup} onClose={closeBackup} />}
      {notice && (
        <div className={`confirm-strip import-panel${notice.ok ? " ok" : ""}`} role="status">
          <span className="grow">{notice.text}</span>
          <button className="icon-btn sm" onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="X" size={14} /></button>
        </div>
      )}
      {select && (
        <div className={`select-bar${confirmBulk ? " confirming" : ""}`} role="toolbar" aria-label="Selected projects">
          {confirmBulk
            ? <>
                <span className="grow" role="alert">Delete {chosen.length} project{chosen.length === 1 ? "" : "s"}{chosenTasks ? ` and move ${chosenTasks} task${chosenTasks === 1 ? "" : "s"} to Trash` : ""}? This can't be undone.</span>
                <button className="btn" onClick={() => setConfirmBulk(false)} autoFocus>Cancel</button>
                <button className="btn btn-danger" onClick={bulkDelete}>Delete {chosen.length}</button>
              </>
            : <>
                <b className="small">{chosen.length} selected</b>
                <span className="tiny muted grow">Click projects to tick them.</span>
                <button className="btn btn-sm" onClick={() => setPicked(chosen.length === filtered.length ? new Set() : new Set(filtered.map((p) => p.id)))}>
                  {chosen.length === filtered.length && filtered.length ? "Clear all" : "Select all"}
                </button>
                <button className="btn btn-sm" disabled={!chosen.length} onClick={bulkArchive}><Icon name="Archive" size={13} />Archive</button>
                <button className="btn btn-sm btn-danger" disabled={!chosen.length} onClick={() => setConfirmBulk(true)}><Icon name="Trash2" size={13} />Delete…</button>
                <button className="btn btn-sm btn-ghost" onClick={stopSelecting}>Cancel</button>
              </>}
        </div>
      )}
      {body}
    </div>
  );
}
