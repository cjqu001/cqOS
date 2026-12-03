import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Bar, DueBadge, Empty } from "../../components/ui";
import { uid } from "../../core/dates";
import { store } from "../../core/store";
import type { Project, ProjectSort, Task } from "../../core/types";
import {
  applyQuickEdit, archiveProject, deleteProject, moveProject, nudgeProject, projectTasks, taskCounts, unarchiveProject,
  type ChecklistItem, type QuickEditDraft,
} from "./util";

/* Shared actions so the card menu and the editor behave the same. */
export const projectActions = {
  archive: (id: string) => store.set("projects", (ps) => ps.map((p) => (p.id === id ? archiveProject(p) : p))),
  unarchive: (id: string) => store.set("projects", (ps) => ps.map((p) => (p.id === id ? unarchiveProject(p) : p))),
  remove: (id: string) => {
    const r = deleteProject(store.get("projects"), store.get("tasks"), id);
    store.set("tasks", () => r.tasks);
    store.set("projects", () => r.projects);
  },
};

/** Inline two-step delete so nothing is lost to a stray click. */
function DeleteConfirm({ project, tasks, onCancel, onDone }: { project: Project; tasks: Task[]; onCancel: () => void; onDone?: () => void }) {
  const n = projectTasks(project.id, tasks).length;
  return (
    <div className="confirm-strip" role="alert">
      <span className="grow">Delete “{project.name}”{n ? ` and move its ${n} task${n > 1 ? "s" : ""} to Trash` : ""}? This can't be undone.</span>
      <button type="button" className="btn" onClick={onCancel} autoFocus>Cancel</button>
      <button type="button" className="btn btn-danger" onClick={() => { projectActions.remove(project.id); onDone?.(); }}>Delete</button>
    </div>
  );
}

/** Card grid: one card per project with notes, "X / Y tasks complete" and a quick editor. */
export function ProjectCards({ projects, tasks, query, sort, onSortCustom }: {
  projects: Project[]; tasks: Task[]; query: string; sort: ProjectSort; onSortCustom: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const open = projects.find((p) => p.id === openId) ?? null;
  const custom = sort === "custom";

  if (!projects.length) return <Empty>{query ? "No matching projects." : "No projects yet. Create your first project."}</Empty>;
  const nudge = (id: string, dir: -1 | 1) => store.set("projects", (ps) => nudgeProject(ps, projects, id, dir));
  return (
    <>
      {custom && <p className="tiny muted" style={{ margin: "0 0 8px" }}>Drag cards to arrange them, or use ⋯ → Move earlier / later.</p>}
      <div className="project-cards">
        {projects.map((p, i) => {
          const { done, total } = taskCounts(p.id, tasks);
          const archived = p.status === "archived";
          return (
            <article key={p.id} className={`project-card${archived ? " archived" : ""}${over === p.id && drag !== p.id ? " over" : ""}${drag === p.id ? " dragging" : ""}`}
              style={{ borderTopColor: p.color }} draggable={custom}
              onDragStart={(e) => { setDrag(p.id); e.dataTransfer.effectAllowed = "move"; }}
              onDragEnd={() => { setDrag(null); setOver(null); }}
              onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(p.id); } }}
              onDrop={(e) => { e.preventDefault(); if (drag && drag !== p.id) store.set("projects", (ps) => moveProject(ps, drag, p.id)); setDrag(null); setOver(null); }}>
              <div className="row">
                {custom && <Icon name="GripVertical" size={14} className="muted" aria-hidden />}
                <h2 className="grow" style={{ fontSize: 15, margin: 0, overflowWrap: "anywhere" }}>{p.name}</h2>
                {p.status !== "active" && <span className={`badge ${p.status === "completed" || archived ? "" : "amber"}`}>{p.status}</span>}
              </div>
              <p className="project-card-notes">{p.description || p.outcome}</p>
              <div className="tiny muted row">
                <span className="grow">{done} / {total} tasks complete</span>
                {p.deadline && p.status === "active" && <DueBadge due={p.deadline} />}
              </div>
              <Bar value={total ? done / total : 0} color={p.color} />
              {confirmId === p.id
                ? <DeleteConfirm project={p} tasks={tasks} onCancel={() => setConfirmId(null)} onDone={() => setConfirmId(null)} />
                : (
                  <div className="row" style={{ marginTop: "auto" }}>
                    <button className="btn grow" style={{ justifyContent: "flex-start" }} onClick={() => setOpenId(p.id)}>Open project</button>
                    <Link to={`/projects/${p.id}`} className="icon-btn" aria-label={`Full page for ${p.name}`} title="Full project page"><Icon name="ExternalLink" size={15} /></Link>
                    <CardMenu open={menuId === p.id} onToggle={(v) => setMenuId(v ? p.id : null)} label={`More actions for ${p.name}`}>
                      {custom
                        ? <>
                            <button role="menuitem" disabled={i === 0} onClick={() => { nudge(p.id, -1); setMenuId(null); }}><Icon name="ArrowLeft" size={14} />Move earlier</button>
                            <button role="menuitem" disabled={i === projects.length - 1} onClick={() => { nudge(p.id, 1); setMenuId(null); }}><Icon name="ArrowRight" size={14} />Move later</button>
                          </>
                        : <button role="menuitem" onClick={() => { onSortCustom(); setMenuId(null); }}><Icon name="GripVertical" size={14} />Arrange by hand…</button>}
                      {archived
                        ? <button role="menuitem" onClick={() => { projectActions.unarchive(p.id); setMenuId(null); }}><Icon name="Archive" size={14} />Unarchive</button>
                        : <button role="menuitem" onClick={() => { projectActions.archive(p.id); setMenuId(null); }}><Icon name="Archive" size={14} />Archive</button>}
                      <button role="menuitem" className="danger" onClick={() => { setConfirmId(p.id); setMenuId(null); }}><Icon name="Trash2" size={14} />Delete…</button>
                    </CardMenu>
                  </div>
                )}
            </article>
          );
        })}
      </div>
      {open && <QuickEdit key={open.id} project={open} tasks={tasks} onClose={() => setOpenId(null)} />}
    </>
  );
}

function CardMenu({ open, onToggle, label, children }: { open: boolean; onToggle: (v: boolean) => void; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onToggle(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, onToggle]);
  return (
    <div className="card-menu-wrap" ref={ref} onKeyDown={(e) => { if (e.key === "Escape") onToggle(false); }}>
      <button className="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => onToggle(!open)}><Icon name="MoreHorizontal" size={16} /></button>
      {open && <div className="card-menu" role="menu">{children}</div>}
    </div>
  );
}

function QuickEdit({ project, tasks, onClose }: { project: Project; tasks: Task[]; onClose: () => void }) {
  const [draft, setDraft] = useState<QuickEditDraft>(() => ({
    name: project.name,
    description: project.description,
    items: projectTasks(project.id, tasks).map((t) => ({ id: t.id, title: t.title, done: t.status === "done" })),
  }));
  const [newTitle, setNewTitle] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const archived = project.status === "archived";

  const setItem = (i: number, patch: Partial<ChecklistItem>) => setDraft((d) => ({ ...d, items: d.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) }));
  const addItem = () => {
    if (!newTitle.trim()) return;
    setDraft((d) => ({ ...d, items: [...d.items, { title: newTitle.trim(), done: false }] }));
    setNewTitle("");
  };
  const save = () => {
    const pending = newTitle.trim() ? { ...draft, items: [...draft.items, { title: newTitle.trim(), done: false }] } : draft;
    if (!pending.name.trim()) return;
    const result = applyQuickEdit(project, store.get("tasks"), pending, new Date().toISOString(), () => uid("t"));
    store.set("tasks", () => result.tasks);
    store.set("projects", (ps) => ps.map((p) => (p.id === project.id ? result.project : p)));
    onClose();
  };
  const visible = draft.items.map((it, i) => ({ it, i })).filter(({ it }) => !it.removed);
  const done = visible.filter(({ it }) => it.done).length;

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={`Edit ${project.name}`}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <div className="dialog-head">
          <i className="dot" style={{ background: project.color }} />
          <h2 className="grow">Project</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="X" size={16} /></button>
        </div>
        <form className="dialog-body" style={{ display: "flex", flexDirection: "column", gap: 12 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="field"><span>Project name</span>
            <input className="input" autoFocus required maxLength={200} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label className="field"><span>Notes</span>
            <textarea className="textarea" rows={4} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </label>
          <div>
            <div className="row small" style={{ fontWeight: 650, marginBottom: 4 }}>Tasks<span className="muted" style={{ fontWeight: 400 }}>{done} / {visible.length} complete</span></div>
            <ul className="list">
              {visible.map(({ it, i }) => (
                <li key={it.id ?? `new-${i}`} className="list-row">
                  <input type="checkbox" checked={it.done} onChange={(e) => setItem(i, { done: e.target.checked })} aria-label={it.title} style={{ accentColor: "var(--accent)" }} />
                  {editing === i
                    ? <input className="input grow" autoFocus value={it.title} aria-label="Task title" onChange={(e) => setItem(i, { title: e.target.value })}
                        onBlur={() => setEditing(null)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEditing(null); } }} />
                    : <span className="grow" style={{ overflowWrap: "anywhere", textDecoration: it.done ? "line-through" : undefined, color: it.done ? "var(--text-3)" : undefined }}>{it.title}</span>}
                  <button type="button" className="btn btn-ghost" onClick={() => setEditing(i)}>Edit</button>
                  <button type="button" className="icon-btn sm" onClick={() => setItem(i, { removed: true })} aria-label={`Remove ${it.title}`}><Icon name="X" size={14} /></button>
                </li>
              ))}
              {!visible.length && <li className="empty small">No tasks yet.</li>}
            </ul>
            <div className="row" style={{ marginTop: 8 }}>
              <input className="input grow" placeholder="Add a task" aria-label="New task" value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }} />
              <button type="button" className="btn" onClick={addItem}>Add</button>
            </div>
            <p className="tiny muted" style={{ margin: "6px 0 0" }}>Tasks are GTD next actions: they also appear in Tasks, Today and voice. Removed tasks go to Trash.</p>
          </div>
        </form>
        {confirmDelete
          ? <div className="dialog-foot"><DeleteConfirm project={project} tasks={tasks} onCancel={() => setConfirmDelete(false)} onDone={onClose} /></div>
          : (
            <div className="dialog-foot" style={{ flexWrap: "wrap" }}>
              <Link to={`/projects/${project.id}`} className="btn btn-ghost">Full project page</Link>
              <button className="btn btn-ghost" title="Unsaved edits are discarded" onClick={() => { if (archived) projectActions.unarchive(project.id); else projectActions.archive(project.id); onClose(); }}>
                <Icon name="Archive" size={14} />{archived ? "Unarchive" : "Archive"}
              </button>
              <button className="btn btn-ghost btn-danger" onClick={() => setConfirmDelete(true)}><Icon name="Trash2" size={14} />Delete</button>
              <span className="spacer" />
              <button className="btn" onClick={onClose}>Close</button>
              <button className="btn btn-primary" onClick={save} disabled={!draft.name.trim()}>Save project</button>
            </div>
          )}
      </div>
    </div>
  );
}
