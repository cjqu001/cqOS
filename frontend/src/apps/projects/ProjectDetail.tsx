import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { TaskRow } from "../../components/TaskRow";
import { ReorderableTaskList } from "../../components/ReorderableTaskList";
import { Avatars, Bar, DueBadge, Empty, PageHead, Panel, SourceBadge, Tabs } from "../../components/ui";
import { agoLabel, relativeLabel, shortDate, uid } from "../../core/dates";
import { store, useCollection } from "../../core/store";
import type { AccessRole, Project, ProjectStatus } from "../../core/types";
import { PROJECT_CATEGORIES, archiveProject, needsAttention, projectProgress } from "./util";

type Tab = "overview" | "tasks" | "research" | "files" | "email" | "team" | "notes";

export default function ProjectDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [projects] = useCollection("projects");
  const [tasks] = useCollection("tasks");
  const [refs] = useCollection("references");
  const [files] = useCollection("files");
  const [emails] = useCollection("emails");
  const [people] = useCollection("collaborators");
  const [manuscripts] = useCollection("manuscripts");
  const [repos] = useCollection("repos");
  const [settings, setSettings] = useCollection("settings");
  const [tabState, setTab] = useState<Tab>("overview");
  const minimal = !!settings.projectsMinimal;
  const tab: Tab = minimal ? "overview" : tabState;
  const top3 = !!settings.projectNextTop3;
  const linksCollapsed = !!settings.projectLinksCollapsed;
  const [editing, setEditing] = useState(params.get("edit") === "1");
  const [newTask, setNewTask] = useState("");
  const [viewAs, setViewAs] = useState<string>("");
  const p = projects.find((x) => x.id === id);
  if (!p) return <div className="page"><Empty>Project not found. <Link to="/projects">All projects</Link></Empty></div>;

  const save = (patch: Partial<Project>) => store.set("projects", (ps) => ps.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
  const ptasks = tasks.filter((t) => t.projectId === p.id);
  const next = ptasks.filter((t) => t.status === "next");
  const prefs = refs.filter((r) => r.projectId === p.id);
  const pfiles = files.filter((f) => f.projectId === p.id);
  const pemails = emails.filter((e) => e.projectId === p.id || p.emailIds.includes(e.id));
  const ms = manuscripts.find((m) => m.id === p.manuscriptId);
  const repo = repos.find((r) => r.name === p.repo);
  const team = people.filter((c) => p.collaborators.includes(c.id));
  const attention = needsAttention(p, tasks);
  const prog = projectProgress(p, tasks);

  const addTask = () => {
    if (!newTask.trim()) return;
    store.set("tasks", (ts) => [...ts, { id: uid("t"), title: newTask.trim(), status: "next", projectId: p.id, createdAt: new Date().toISOString(), source: "user", context: "@computer" }]);
    save({ activity: [{ at: new Date().toISOString(), who: "You", text: `Added task “${newTask.trim()}”` }, ...p.activity] });
    setNewTask("");
  };

  const setRole = (cid: string, role: AccessRole | "none") => {
    store.set("collaborators", (cs) => cs.map((c) => {
      if (c.id !== cid) return c;
      const access = { ...c.access };
      if (role === "none") delete access[p.id]; else access[p.id] = role;
      return { ...c, access };
    }));
    if (role === "none") save({ collaborators: p.collaborators.filter((x) => x !== cid) });
    else if (!p.collaborators.includes(cid)) save({ collaborators: [...p.collaborators, cid], shared: true });
  };

  const viewer = people.find((c) => c.id === viewAs);

  return (
    <div className="page">
      <div className="small muted" style={{ marginBottom: 6 }}><Link to="/projects">Projects</Link> / {p.category}</div>
      <PageHead title={p.name} sub={minimal ? undefined : <span className="row wrap" style={{ gap: 8 }}>
        <span className={`badge ${p.status === "active" ? "green" : "amber"}`}>{p.status}</span>
        <span className="badge">Priority {p.priority}</span>
        {p.deadline && <><span className="muted">Deadline</span><DueBadge due={p.deadline} /></>}
        {p.shared && <span className="badge blue"><Icon name="Users" size={11} />Shared workspace</span>}
        {attention.map((a) => <span key={a} className="badge amber">{a}</span>)}
      </span>}
        actions={<>
          {!minimal && <Avatars ids={p.collaborators} />}
          <button className={`btn btn-ghost${minimal ? " on" : ""}`} aria-pressed={minimal} onClick={() => setSettings((s) => ({ ...s, projectsMinimal: !minimal }))}
            title={minimal ? "Show status, tabs and side columns again" : "Hide status, tabs and side columns"}>
            <Icon name={minimal ? "LayoutDashboard" : "Minimize2"} size={14} />{minimal ? "Full view" : "Minimal"}
          </button>
          <button className="btn" onClick={() => setEditing((v) => !v)}><Icon name="Pencil" size={14} />{editing ? "Done" : "Edit"}</button>
        </>} />

      {editing && (
        <div className="panel" style={{ padding: 12, marginBottom: 12 }}>
          <div className="grid cols-4" style={{ gap: 10 }}>
            <label className="field"><span>Name</span><input className="input" value={p.name} onChange={(e) => save({ name: e.target.value })} /></label>
            <label className="field"><span>Category</span><select className="select" value={p.category} onChange={(e) => save({ category: e.target.value })}>{Array.from(new Set([...PROJECT_CATEGORIES, p.category])).map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="field"><span>Status</span><select className="select" value={p.status} onChange={(e) => { const v = e.target.value as ProjectStatus; if (v === "archived") store.set("projects", (ps) => ps.map((x) => (x.id === p.id ? archiveProject(x) : x))); else save({ status: v, statusBeforeArchive: undefined }); }}>{["active", "on-hold", "someday", "completed", "archived"].map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="field"><span>Deadline</span><input className="input" type="date" value={p.deadline ?? ""} onChange={(e) => save({ deadline: e.target.value || undefined })} /></label>
            <label className="field" style={{ gridColumn: "span 2" }}><span>Desired outcome</span><input className="input" value={p.outcome} onChange={(e) => save({ outcome: e.target.value })} /></label>
            <label className="field" style={{ gridColumn: "span 2" }}><span>Description</span><input className="input" value={p.description} onChange={(e) => save({ description: e.target.value })} /></label>
            <label className="field"><span>Colour</span><input className="input" type="color" value={p.color} onChange={(e) => save({ color: e.target.value })} /></label>
            <label className="field"><span>Priority</span><select className="select" value={p.priority} onChange={(e) => save({ priority: Number(e.target.value) as 1 | 2 | 3 })}><option value={1}>1 — high</option><option value={2}>2</option><option value={3}>3 — low</option></select></label>
            <label className="field"><span>GitHub repo</span><input className="input" value={p.repo ?? ""} onChange={(e) => save({ repo: e.target.value || undefined })} /></label>
            <label className="field"><span>Zotero collection</span><input className="input" value={p.zoteroCollection ?? ""} onChange={(e) => save({ zoteroCollection: e.target.value || undefined })} /></label>
          </div>
        </div>
      )}

      {!minimal && <Tabs value={tab} onChange={setTab} items={[
        { id: "overview", label: "Overview" }, { id: "tasks", label: "Tasks", count: ptasks.filter((t) => !["done", "trash"].includes(t.status)).length },
        { id: "research", label: "Research & writing", count: prefs.length + (ms ? 1 : 0) }, { id: "files", label: "Files", count: pfiles.length },
        { id: "email", label: "Emails", count: pemails.length }, { id: "team", label: "Collaboration", count: team.length }, { id: "notes", label: "Notes" },
      ]} />}

      {tab === "overview" && (
        <div className={minimal ? "project-minimal" : "grid main-side"}>
          <div className="col" style={{ gap: "var(--gap)" }}>
            {minimal ? (
              <div className="doc-intro">
                {p.outcome && <p className="doc-outcome"><Icon name="Target" size={14} className="muted" />{p.outcome}</p>}
                {p.description && <p className="small dim">{p.description}</p>}
                <div className="row doc-progress"><div className="grow"><Bar value={prog} color={p.color} /></div><span className="num tiny muted">{Math.round(prog * 100)}%</span></div>
              </div>
            ) : <Panel title="Desired outcome" icon="Target">
              <p style={{ fontSize: 14, fontWeight: 550 }}>{p.outcome}</p>
              <p className="small dim" style={{ marginTop: 6 }}>{p.description}</p>
              <div className="row" style={{ marginTop: 10 }}><span className="small muted" style={{ width: 70 }}>Progress</span><div className="grow"><Bar value={prog} color={p.color} /></div><span className="num small">{Math.round(prog * 100)}%</span></div>
            </Panel>}
            <Panel title={<>Next actions <span className="tiny muted num">{next.length}</span></>} icon="Compass" flush
              actions={next.length > 3 && (
                <button className="btn btn-ghost btn-sm" onClick={() => setSettings((s) => ({ ...s, projectNextTop3: !top3 }))}>
                  {top3 ? `Show all ${next.length}` : "Show top 3"}
                </button>
              )}>
              {next.length
                ? <ReorderableTaskList tasks={top3 ? next.slice(0, 3) : next} />
                : <div className="mock-banner" style={{ margin: 12 }}><Icon name="AlertTriangle" size={14} />Every active project needs a next action. Add one below.</div>}
              {top3 && next.length > 3 && (
                <button className="list-more" onClick={() => setSettings((s) => ({ ...s, projectNextTop3: false }))}>+ {next.length - 3} more</button>
              )}
              <form className="add-task-row" onSubmit={(e) => { e.preventDefault(); addTask(); }}>
                <Icon name="Plus" size={14} className="muted" />
                <input className="input grow" placeholder="Add a next action and press Enter" aria-label="Add a next action" value={newTask} onChange={(e) => setNewTask(e.target.value)} />
                {newTask.trim() && <button className="btn btn-sm" type="submit">Add</button>}
              </form>
            </Panel>
            {minimal && (
              <Panel title="Notes" icon="NotebookPen">
                <textarea className="textarea doc-notes" rows={Math.min(24, Math.max(4, (p.notes || "").split("\n").length + 1))} value={p.notes}
                  placeholder="Write anything about this project: plans, decisions, links. Saves as you type." aria-label="Project notes"
                  onChange={(e) => save({ notes: e.target.value })} />
              </Panel>
            )}
            {(!minimal || p.milestones.length > 0) && <Panel title="Milestones" icon="Milestone" flush>
              <ul className="list">
                {p.milestones.map((m) => (
                  <li key={m.id} className="list-row">
                    <button className={`tick ${m.done ? "done" : ""}`} onClick={() => save({ milestones: p.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)) })} aria-label={`Toggle ${m.title}`}><Icon name="Check" size={11} strokeWidth={3} /></button>
                    <span className="grow" style={{ textDecoration: m.done ? "line-through" : undefined, color: m.done ? "var(--text-3)" : undefined }}>{m.title}</span>
                    <span className="small muted num">{shortDate(m.date)}</span>
                    {!m.done && <DueBadge due={m.date} />}
                  </li>
                ))}
              </ul>
            </Panel>}
            <Panel title="Linked across the ecosystem" icon="Network" className={linksCollapsed ? "panel-collapsed" : undefined}
              actions={<button className="icon-btn sm" aria-expanded={!linksCollapsed} aria-label={linksCollapsed ? "Expand linked items" : "Collapse linked items"}
                onClick={() => setSettings((s) => ({ ...s, projectLinksCollapsed: !linksCollapsed }))}>
                <Icon name={linksCollapsed ? "ChevronRight" : "ChevronDown"} size={15} />
              </button>}>
              {!linksCollapsed && <>
              <div className="grid cols-3" style={{ gap: 8 }}>
                <LinkCard icon="PenLine" label="Manuscript" value={ms ? ms.title.slice(0, 48) + "…" : "—"} to={ms ? `/writing/${ms.id}` : undefined} />
                <LinkCard icon="Library" label="Zotero collection" value={p.zoteroCollection ? `${p.zoteroCollection} (${prefs.length})` : "—"} to={p.zoteroCollection ? `/zotero?collection=${encodeURIComponent(p.zoteroCollection)}` : undefined} />
                <LinkCard icon="Github" label="Repository" value={repo ? `${repo.name} · ${repo.openIssues} issues` : p.repo ?? "—"} to={repo ? "/github" : undefined} />
                <LinkCard icon="FileText" label="Files" value={`${pfiles.length} files`} to={`/files?project=${p.id}`} />
                <LinkCard icon="Mail" label="Emails" value={`${pemails.length} threads`} to="/email" />
                <LinkCard icon="Hourglass" label="Waiting for" value={`${ptasks.filter((t) => t.status === "waiting").length} items`} to="/tasks?view=waiting" />
              </div>
              <p className="tiny muted" style={{ marginTop: 8 }}>The project stores references (ids, URLs, collection names) — source files stay in Zotero, the NAS, GitHub and email.</p>
              </>}
            </Panel>
          </div>
          {!minimal && <div className="col" style={{ gap: "var(--gap)" }}>
            <Panel title="AI summary" icon="Sparkles" actions={<SourceBadge source="mock" />}>
              <p className="small" style={{ lineHeight: 1.6 }}>{p.summary || "No summary yet."}</p>
              <p className="tiny muted" style={{ marginTop: 6 }}>Phase 6: generated by a local model (Ollama) from tasks, activity, emails and manuscript changes.</p>
            </Panel>
            <Panel title="Activity" icon="Activity" flush>
              <ul className="list">
                {p.activity.map((a, i) => (
                  <li key={i} className="list-row small" style={{ alignItems: "flex-start" }}>
                    <span className="grow"><b style={{ fontWeight: 600 }}>{a.who}</b> <span className="dim">{a.text}</span></span>
                    <span className="tiny muted">{agoLabel(a.at)}</span>
                  </li>
                ))}
              </ul>
              {!p.activity.length && <Empty>No activity yet</Empty>}
            </Panel>
          </div>}
        </div>
      )}

      {tab === "tasks" && (
        <Panel title="Project tasks" icon="ListChecks" flush actions={<div className="row"><input className="input" style={{ width: 260 }} placeholder="Add a task…" value={newTask} onChange={(e) => setNewTask(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTask()} /><button className="btn" onClick={addTask}><Icon name="Plus" size={14} /></button></div>}>
          {(["next", "waiting", "scheduled", "done"] as const).map((s) => {
            const list = ptasks.filter((t) => t.status === s);
            if (!list.length) return null;
            return (<div key={s}><div className="tiny muted" style={{ padding: "8px 12px 2px", textTransform: "uppercase", fontWeight: 600, letterSpacing: ".05em" }}>{s}</div>{s === "done" ? <ul className="list">{list.map((t) => <TaskRow key={t.id} task={t} showProject={false} />)}</ul> : <ReorderableTaskList tasks={list} />}</div>);
          })}
        </Panel>
      )}

      {tab === "research" && (
        <div className="grid cols-2">
          <Panel title="Manuscript" icon="PenLine">
            {ms ? (
              <div className="col">
                <Link to={`/writing/${ms.id}`} style={{ fontWeight: 600 }}>{ms.title}</Link>
                <div className="row small"><span className="badge accent">{ms.status}</span><span className="muted">{ms.journal}</span><span className="muted">· {ms.comments.filter((c) => !c.resolved).length} open comments</span></div>
                <Link className="btn btn-sm" to={`/writing/${ms.id}`} style={{ alignSelf: "flex-start" }}><Icon name="PenLine" size={13} />Open in Academic Writing</Link>
              </div>
            ) : <Empty>No manuscript linked.</Empty>}
          </Panel>
          <Panel title={`Zotero references — ${p.zoteroCollection ?? "no collection"}`} icon="Library" flush actions={<SourceBadge source="mock" />}>
            <ul className="list">{prefs.map((r) => <li key={r.id} className="list-row small"><Icon name={r.hasPdf ? "FileText" : "Link2"} size={13} className="muted" /><span className="grow truncate">{r.title}</span><span className="muted">{r.authors.split(",")[0]} {r.year}</span></li>)}</ul>
            {!prefs.length && <Empty>No references linked.</Empty>}
          </Panel>
        </div>
      )}

      {tab === "files" && (
        <Panel title="Associated files" icon="FolderOpen" flush footer={<>Files are referenced in place on the NAS — nothing is copied.</>}>
          <ul className="list">{pfiles.map((f) => <li key={f.id} className="list-row small"><Icon name="FileText" size={13} className="muted" /><span className="grow truncate">{f.name}</span><code className="tiny muted">{f.path}</code><span className="muted tiny">{relativeLabel(f.modified)}</span></li>)}</ul>
          {!pfiles.length && <Empty>No files linked.</Empty>}
        </Panel>
      )}

      {tab === "email" && (
        <Panel title="Relevant emails" icon="Mail" flush actions={<SourceBadge source="mock" />}>
          <ul className="list">{pemails.map((e) => <li key={e.id} className="list-row small"><span style={{ width: 140 }} className="truncate" >{e.from}</span><span className="grow truncate"><b style={{ fontWeight: 600 }}>{e.subject}</b> <span className="muted">— {e.snippet}</span></span><span className="tiny muted">{agoLabel(e.received)}</span></li>)}</ul>
          {!pemails.length && <Empty>No emails linked.</Empty>}
        </Panel>
      )}

      {tab === "team" && (
        <div className="grid main-side">
          <Panel title="Members & project-level access" icon="Users" flush footer={<>Collaborators only ever see the projects they’re invited to — never your personal dashboard, habits, email or finances.</>}>
            <ul className="list">
              <li className="list-row"><span className="avatar" style={{ background: "var(--accent)" }}>CQ</span><span className="grow">You</span><span className="badge accent">Owner</span></li>
              {people.map((c) => {
                const role = c.access[p.id];
                return (
                  <li key={c.id} className="list-row">
                    <span className="avatar" style={{ background: c.color }}>{c.initials}</span>
                    <span className="grow"><span style={{ fontWeight: 550 }}>{c.name}</span> <span className="tiny muted">{c.role}</span></span>
                    <select className="select" style={{ width: 140 }} value={role ?? "none"} onChange={(e) => setRole(c.id, e.target.value as AccessRole | "none")} aria-label={`Access for ${c.name}`}>
                      <option value="none">No access</option><option value="viewer">Viewer</option><option value="commenter">Commenter</option><option value="editor">Editor</option>
                    </select>
                  </li>
                );
              })}
            </ul>
          </Panel>
          <Panel title="Preview as collaborator" icon="Eye">
            <select className="select" value={viewAs} onChange={(e) => setViewAs(e.target.value)} aria-label="Preview as"><option value="">Choose a person…</option>{team.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            {viewer && (
              <div className="col" style={{ marginTop: 10, gap: 6 }}>
                <div className="small"><b>{viewer.name}</b> sees a separate workspace portal with:</div>
                {projects.filter((x) => viewer.access[x.id]).map((x) => <div key={x.id} className="row small"><i className="dot" style={{ background: x.color }} /><span className="grow">{x.name}</span><span className="badge">{viewer.access[x.id]}</span></div>)}
                <div className="divider" />
                <div className="tiny muted">Hidden from {viewer.name.split(" ")[0]}: Today dashboard, habits, personal tasks, email, calendar, finances, files outside shared folders, other projects.</div>
                <div className="mock-banner"><Icon name="Info" size={13} />Concept preview — collaborator accounts arrive in Phase 4.</div>
              </div>
            )}
          </Panel>
        </div>
      )}

      {tab === "notes" && (
        <Panel title="Project notes (Markdown)" icon="NotebookPen">
          <textarea className="textarea" rows={12} value={p.notes} onChange={(e) => save({ notes: e.target.value })} style={{ fontFamily: "var(--mono)", fontSize: 12.5 }} />
        </Panel>
      )}
    </div>
  );
}

function LinkCard({ icon, label, value, to }: { icon: string; label: string; value: string; to?: string }) {
  const inner = (<><div className="row tiny muted"><Icon name={icon} size={13} />{label}</div><div className="small truncate" style={{ fontWeight: 550 }}>{value}</div></>);
  return to ? <Link to={to} className="tile" style={{ minHeight: 0, gap: 4 }}>{inner}</Link> : <div className="tile" style={{ minHeight: 0, gap: 4, cursor: "default" }}>{inner}</div>;
}
