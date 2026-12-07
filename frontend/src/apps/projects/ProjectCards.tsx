import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Bar, DueBadge, Empty, Seg } from "../../components/ui";
import { QuickAddTask } from "../../components/QuickAddTask";
import { ReorderableTaskList } from "../../components/ReorderableTaskList";
import { uid } from "../../core/dates";
import { store, useSettings } from "../../core/store";
import type { Project, ProjectGroup, ProjectSort, Task } from "../../core/types";
import {
  addGroup, applyQuickEdit, archiveProject, deleteGroup, deleteProject, groupSections, moveGroup, moveProjectToCard, nudgeProject, placeGroup,
  projectTasks, renameGroup, setProjectGroup, sortedGroups, taskCounts, unarchiveProject, type ChecklistItem, type QuickEditDraft,
  cardTasks, resetBoardLayout, setCardLayout, splitPinned,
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

/** Card board: projects in user-named groups (stacked in the user's order), each a card with a quick editor. */
export function ProjectCards({ projects, tasks, groups, query, sort, onSortCustom, minimal, editLayout = false, onDoneLayout }: {
  projects: Project[]; tasks: Task[]; groups: ProjectGroup[]; query: string; sort: ProjectSort; onSortCustom: () => void; minimal?: boolean;
  /** Edit layout mode: card sizes, pins, columns and drag handles are shown only here. */
  editLayout?: boolean; onDoneLayout?: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmGroup, setConfirmGroup] = useState<string | null>(null);
  const [dragGroup, setDragGroup] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [settings, setSettings] = useSettings();
  const open = projects.find((p) => p.id === openId) ?? null;
  const custom = sort === "custom";
  const searching = !!query.trim();
  const ordered = sortedGroups(groups);

  const { pinned, rest } = splitPinned(projects);
  const sections = groupSections(rest, groups).filter((s) => !searching || s.projects.length);
  const cols = settings.projectColumns;
  const top3 = !!settings.projectCardTop3;
  const gridClass = `project-cards${cols ? " fixed-cols" : ""}`;
  const gridStyle = cols ? ({ "--cols": cols } as React.CSSProperties) : undefined;
  if (!projects.length && !groups.length) return <Empty>{searching ? "No matching projects." : "No projects yet. Create your first project."}</Empty>;

  const setGroups = (fn: (g: ProjectGroup[]) => ProjectGroup[]) => store.set("projectGroups", fn);
  const newGroup = () => { const id = uid("g"); setGroups((g) => addGroup(g, "New group", id)); setRenaming(id); };
  const endDrag = () => { setDrag(null); setDragGroup(null); setOver(null); };
  const layout = (id: string, patch: Partial<NonNullable<Project["card"]>>) => store.set("projects", (ps) => setCardLayout(ps, id, patch));
  const addTask = (projectId: string, title: string) =>
    store.set("tasks", (ts) => [...ts, { id: uid("t"), title, status: "next", projectId, createdAt: new Date().toISOString(), source: "user" }]);
  const canDrag = custom && editLayout;

  const renderCard = (p: Project, i: number, list: Project[]) => {
    const archived = p.status === "archived";
    const otherGroups = ordered.filter((g) => g.id !== p.groupId);
    const open = cardTasks(p.id, tasks);
    const showAll = !top3 || !!p.card?.showAll;
    const shown = showAll ? open : open.slice(0, 3);
    const folded = !!p.card?.collapsed;
    const isPinned = !!p.card?.pinned;
    const { done, total } = taskCounts(p.id, tasks);
    const size = cols === 1 ? undefined : p.card?.size;
    return (
      <article key={p.id} className={`project-card${size ? ` size-${size}` : ""}${folded ? " folded" : ""}${archived ? " archived" : ""}${over === p.id && drag !== p.id ? " over" : ""}${drag === p.id ? " dragging" : ""}`}
        style={{ borderTopColor: p.color }} draggable={canDrag} aria-label={p.name}
        onDragStart={(e) => { setDrag(p.id); e.dataTransfer.effectAllowed = "move"; }}
        onDragEnd={endDrag}
        onDragOver={(e) => { if (drag) { e.preventDefault(); e.stopPropagation(); setOver(p.id); } }}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (drag && drag !== p.id) store.set("projects", (ps) => moveProjectToCard(ps, drag, p.id)); endDrag(); }}>
        <div className="card-head">
          {canDrag && <Icon name="GripVertical" size={14} className="muted" aria-hidden />}
          <button className="icon-btn sm" aria-expanded={!folded} aria-label={folded ? `Expand ${p.name}` : `Collapse ${p.name}`} onClick={() => layout(p.id, { collapsed: !folded })}>
            <Icon name={folded ? "ChevronRight" : "ChevronDown"} size={14} />
          </button>
          <button className="card-title grow" onClick={() => setOpenId(p.id)} title="Edit name, notes and tasks">{p.name}</button>
          {isPinned && !editLayout && <Icon name="Pin" size={13} className="muted" aria-label="Pinned" />}
          {p.status !== "active" && <span className={`badge ${p.status === "completed" || archived ? "" : "amber"}`}>{p.status}</span>}
          {p.deadline && p.status === "active" && <DueBadge due={p.deadline} />}
          {folded && <span className="tiny muted num" title={`${open.length} open tasks`}>{open.length}</span>}
          <Link to={`/projects/${p.id}`} className="icon-btn sm" aria-label={`Full page for ${p.name}`} title="Full project page"><Icon name="ExternalLink" size={14} /></Link>
          <CardMenu open={menuId === p.id} onToggle={(v) => setMenuId(v ? p.id : null)} label={`More actions for ${p.name}`}>
            <button role="menuitem" onClick={() => { setOpenId(p.id); setMenuId(null); }}><Icon name="Pencil" size={14} />Edit name, notes &amp; tasks…</button>
            <button role="menuitem" onClick={() => { layout(p.id, { pinned: !isPinned }); setMenuId(null); }}><Icon name={isPinned ? "PinOff" : "Pin"} size={14} />{isPinned ? "Unpin" : "Pin to top"}</button>
            {custom
              ? <>
                  <button role="menuitem" disabled={i === 0} onClick={() => { store.set("projects", (ps) => nudgeProject(ps, list, p.id, -1)); setMenuId(null); }}><Icon name="ArrowLeft" size={14} />Move earlier</button>
                  <button role="menuitem" disabled={i === list.length - 1} onClick={() => { store.set("projects", (ps) => nudgeProject(ps, list, p.id, 1)); setMenuId(null); }}><Icon name="ArrowRight" size={14} />Move later</button>
                </>
              : <button role="menuitem" onClick={() => { onSortCustom(); setMenuId(null); }}><Icon name="GripVertical" size={14} />Arrange by hand…</button>}
            {(otherGroups.length > 0 || p.groupId) && <div className="card-menu-label">Move to group</div>}
            {otherGroups.map((g) => (
              <button key={g.id} role="menuitem" onClick={() => { store.set("projects", (ps) => setProjectGroup(ps, p.id, g.id)); setMenuId(null); }}><Icon name="FolderOpen" size={14} />{g.name}</button>
            ))}
            {p.groupId && <button role="menuitem" onClick={() => { store.set("projects", (ps) => setProjectGroup(ps, p.id, undefined)); setMenuId(null); }}><Icon name="FolderOpen" size={14} />Ungrouped</button>}
            <button role="menuitem" onClick={() => {
              const id = uid("g");
              setGroups((g) => addGroup(g, "New group", id));
              store.set("projects", (ps) => setProjectGroup(ps, p.id, id));
              setRenaming(id); setMenuId(null);
            }}><Icon name="FolderPlus" size={14} />New group with this…</button>
            <div className="card-menu-sep" />
            {archived
              ? <button role="menuitem" onClick={() => { projectActions.unarchive(p.id); setMenuId(null); }}><Icon name="Archive" size={14} />Unarchive</button>
              : <button role="menuitem" onClick={() => { projectActions.archive(p.id); setMenuId(null); }}><Icon name="Archive" size={14} />Archive</button>}
            <button role="menuitem" className="danger" onClick={() => { setConfirmId(p.id); setMenuId(null); }}><Icon name="Trash2" size={14} />Delete…</button>
          </CardMenu>
        </div>
        {editLayout && (
          <div className="card-layout-bar">
            <Seg label={`Size of ${p.name}`} value={p.card?.size ?? "normal"} onChange={(v) => layout(p.id, { size: v === "normal" ? undefined : v })}
              items={[{ id: "normal", label: "Normal" }, { id: "wide", label: "Wide" }, { id: "full", label: "Full row" }]} />
            <button className={`btn btn-sm${isPinned ? " on" : ""}`} aria-pressed={isPinned} onClick={() => layout(p.id, { pinned: !isPinned })}>
              <Icon name="Pin" size={13} />{isPinned ? "Pinned" : "Pin"}
            </button>
          </div>
        )}
        {!folded && <>
          {!minimal && p.description && <p className="project-card-notes">{p.description}</p>}
          {shown.length
            ? <ReorderableTaskList tasks={shown} compact />
            : <p className="tiny muted card-empty">No open tasks.</p>}
          {!showAll && open.length > 3 && <button className="list-more" onClick={() => layout(p.id, { showAll: true })}>+ {open.length - 3} more</button>}
          {top3 && p.card?.showAll && open.length > 3 && <button className="list-more" onClick={() => layout(p.id, { showAll: false })}>Show top 3</button>}
          <QuickAddTask contexts={false} placeholder={`Add a task to ${p.name}`} className="card-add" onAdd={(title) => addTask(p.id, title)} />
          {!minimal && total > 0 && <div className="card-progress" title={`${done} of ${total} tasks done`}><Bar value={done / total} color={p.color} /></div>}
        </>}
        {confirmId === p.id && <DeleteConfirm project={p} tasks={tasks} onCancel={() => setConfirmId(null)} onDone={() => setConfirmId(null)} />}
      </article>
    );
  };

  return (
    <>
      {editLayout && (
        <div className="layout-bar" role="toolbar" aria-label="Edit layout">
          <b className="small">Edit layout</b>
          <Seg label="Columns" value={String(cols ?? 0)} onChange={(v) => setSettings({ projectColumns: v === "0" ? undefined : Number(v) })}
            items={[{ id: "0", label: "Auto" }, { id: "1", label: "1" }, { id: "2", label: "2" }, { id: "3", label: "3" }, { id: "4", label: "4" }]} />
          <Seg label="Tasks per card" value={top3 ? "top3" : "all"} onChange={(v) => setSettings({ projectCardTop3: v === "top3" || undefined })}
            items={[{ id: "all", label: "All tasks" }, { id: "top3", label: "Top 3" }]} />
          <span className="tiny muted grow">Drag cards by the grip to move them; set each card's size or pin it.</span>
          {confirmReset
            ? <>
                <span className="small">Reset every card's size, pin and fold, and the columns?</span>
                <button className="btn btn-sm" onClick={() => setConfirmReset(false)}>Cancel</button>
                <button className="btn btn-sm btn-danger" onClick={() => {
                  store.set("projects", resetBoardLayout);
                  setSettings({ projectColumns: undefined, projectCardTop3: undefined });
                  setConfirmReset(false);
                }}>Reset</button>
              </>
            : <button className="btn btn-sm" onClick={() => setConfirmReset(true)}>Restore defaults</button>}
          <button className="btn btn-sm btn-primary" onClick={() => { setConfirmReset(false); onDoneLayout?.(); }}>Done</button>
        </div>
      )}
      {searching && !sections.length && !pinned.length && <Empty>No matching projects.</Empty>}
      {pinned.length > 0 && (
        <section className="project-group pinned-group" aria-label="Pinned">
          <div className="group-head">
            <span className="group-grip" />
            <span className="icon-btn sm" aria-hidden="true"><Icon name="Pin" size={14} /></span>
            <h3 className="group-name">Pinned</h3>
            <span className="tiny muted">{pinned.length}</span>
          </div>
          <div className={gridClass} style={gridStyle}>{pinned.map((p, i) => renderCard(p, i, pinned))}</div>
        </section>
      )}
      <div className="project-groups">
        {sections.map(({ group, projects: list }) => {
          const key = group?.id ?? "ungrouped";
          const gi = group ? ordered.findIndex((g) => g.id === group.id) : -1;
          const collapsed = (group ? !!group.collapsed : !!settings.ungroupedCollapsed) && !searching;
          const showHead = groups.length > 0;
          return (
            <section key={key} className={`project-group${over === `group:${key}` ? " over" : ""}`} aria-label={group?.name ?? "Ungrouped"}
              onDragOver={(e) => { if (drag || (dragGroup && dragGroup !== group?.id)) { e.preventDefault(); setOver(`group:${key}`); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) store.set("projects", (ps) => setProjectGroup(ps, drag, group?.id));
                else if (dragGroup) setGroups((g) => placeGroup(g, dragGroup, group?.id));
                endDrag();
              }}>
              {showHead && (
                <div className="group-head" draggable={!!group && renaming !== group.id && !searching}
                  onDragStart={(e) => { if (!group) return; e.dataTransfer.effectAllowed = "move"; setDragGroup(group.id); }} onDragEnd={endDrag}
                  title={group ? "Drag to reorder groups" : undefined}>
                  {group ? <span className="group-grip" aria-hidden="true"><Icon name="GripVertical" size={14} /></span> : <span className="group-grip" />}
                  <button className="icon-btn sm" aria-label={collapsed ? `Expand ${group?.name ?? "Ungrouped"}` : `Collapse ${group?.name ?? "Ungrouped"}`} aria-expanded={!collapsed}
                    onClick={() => group
                      ? setGroups((g) => g.map((x) => (x.id === group.id ? { ...x, collapsed: !x.collapsed } : x)))
                      : setSettings({ ungroupedCollapsed: !settings.ungroupedCollapsed })}>
                    <Icon name={collapsed ? "ChevronRight" : "ChevronDown"} size={14} />
                  </button>
                  {group && renaming === group.id
                    ? <input className="input group-name-input" autoFocus defaultValue={group.name} aria-label="Group name" maxLength={80}
                        onFocus={(e) => e.currentTarget.select()}
                        onBlur={(e) => { setGroups((g) => renameGroup(g, group.id, e.currentTarget.value)); setRenaming(null); }}
                        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = group.name; e.currentTarget.blur(); } }} />
                    : <h3 className="group-name" onDoubleClick={() => group && setRenaming(group.id)} title={group ? "Double-click to rename" : undefined}>{group?.name ?? "Ungrouped"}</h3>}
                  <span className="tiny muted">{list.length}</span>
                  <span className="spacer" />
                  {group && (
                    <span className="group-actions">
                      <button className="icon-btn sm" aria-label={`Move ${group.name} up`} title="Move group up" disabled={gi <= 0} onClick={() => setGroups((g) => moveGroup(g, group.id, -1))}><Icon name="ArrowUp" size={14} /></button>
                      <button className="icon-btn sm" aria-label={`Move ${group.name} down`} title="Move group down" disabled={gi >= ordered.length - 1} onClick={() => setGroups((g) => moveGroup(g, group.id, 1))}><Icon name="ArrowDown" size={14} /></button>
                      <button className="icon-btn sm" aria-label={`Rename ${group.name}`} title="Rename group" onClick={() => setRenaming(group.id)}><Icon name="Pencil" size={13} /></button>
                      <button className="icon-btn sm" aria-label={`Delete group ${group.name}`} title="Delete group (keeps its projects)" onClick={() => setConfirmGroup(group.id)}><Icon name="Trash2" size={13} /></button>
                    </span>
                  )}
                </div>
              )}
              {group && confirmGroup === group.id && (
                <div className="confirm-strip" role="alert" style={{ marginBottom: 8 }}>
                  <span className="grow">Delete the group “{group.name}”? Its {list.length} project{list.length === 1 ? "" : "s"} will move to Ungrouped; nothing else is deleted.</span>
                  <button className="btn" onClick={() => setConfirmGroup(null)} autoFocus>Cancel</button>
                  <button className="btn btn-danger" onClick={() => {
                    const r = deleteGroup(store.get("projectGroups"), store.get("projects"), group.id);
                    store.set("projects", () => r.projects);
                    setGroups(() => r.groups);
                    setConfirmGroup(null);
                  }}>Delete group</button>
                </div>
              )}
              {!collapsed && (list.length
                ? (
                  <div className={gridClass} style={gridStyle}>{list.map((p, i) => renderCard(p, i, list))}</div>
                )
                : <div className="group-empty tiny muted">{custom ? "Drag projects here, or use ⋯ → Move to group." : "No projects in this group. Use ⋯ → Move to group."}</div>)}
            </section>
          );
        })}
      </div>
      {!searching && <button className="btn btn-ghost add-group" onClick={newGroup}><Icon name="FolderPlus" size={14} />New group</button>}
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
