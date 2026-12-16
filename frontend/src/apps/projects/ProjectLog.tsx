import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Bar, Empty } from "../../components/ui";
import { TaskEditor } from "../../components/TaskEditor";
import { MindDumpPanel } from "./MindDumpPanel";
import { PlanLine, TaskInlineEdit, toggleTask } from "../../components/TaskRow";
import { FoundChips, useComposer } from "../../components/TaskComposer";
import { doneLabel, isoDate, timeLabel } from "../../core/dates";
import { store, useSettings } from "../../core/store";
import { usePhone } from "../../core/usePhone";
import type { Project, ProjectGroup, Task } from "../../core/types";
import { cardTasks, isBareClick, moveProject, setCardLayout, splitPinned, taskCounts } from "./util";

/** Multi-select state shared by the Log, Cards and List views. */
export interface ProjectSelection { ids: Set<string>; toggle: (id: string) => void }

/** Tasks finished today stay on the card (struck through) so a mis-click is one click to undo. */
export function doneToday(projectId: string, tasks: Task[], today = isoDate()): Task[] {
  return tasks.filter((t) => t.projectId === projectId && t.status === "done" && !!t.completedAt && isoDate(new Date(t.completedAt)) === today);
}

/**
 * Project grid: one compact card per project (name, description, task count, progress)
 * its open tasks and an inline "Add task…" box. Clicking the name hides or shows the tasks.
 */
export function ProjectLog({ projects, tasks, query, onNewProject, select }: {
  projects: Project[]; tasks: Task[]; groups: ProjectGroup[]; query: string; onNewProject: () => void;
  /** When set, panels show a checkbox and a click on the panel selects it. */
  select?: ProjectSelection;
}) {
  const searching = !!query.trim();
  const { pinned, rest } = splitPinned(projects);
  // One flat board (no groups): pinned first, then the rest in the user's order.
  const list = [...pinned, ...rest];
  const [editing, setEditing] = useState<Task | null>(null);
  const [settings, setSettings] = useSettings();
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const endDrag = () => { setDrag(null); setOver(null); };
  const drop = (targetId: string) => {
    if (drag && drag !== targetId) {
      store.set("projects", (ps) => moveProject(ps, drag, targetId));
      if (settings.projectSort !== "custom") setSettings({ projectSort: "custom" });
    }
    endDrag();
  };
  const dnd = (id: string) => ({
    draggable: !searching && !select,
    className: `${drag === id ? " dragging" : ""}${over === id && drag !== id ? " over" : ""}`,
    onDragStart: (e: React.DragEvent) => { setDrag(id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); },
    onDragOver: (e: React.DragEvent) => { if (drag) { e.preventDefault(); if (over !== id) setOver(id); } },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); drop(id); },
    onDragEnd: endDrag,
  });

  return (
    <div className="rlog rlog-layout">
      <div className="rlog-main">
      {!projects.length && <Empty>{searching ? "No matching projects." : "No projects yet. Create your first project."}</Empty>}
      {list.length > 0 && (
        <div className="rlog-grid">
          {list.map((p) => <LogPanel key={p.id} project={p} tasks={tasks} onEdit={setEditing} dnd={dnd(p.id)} select={select} />)}
          {!searching && !select && <button className="rlog-panel rlog-new" onClick={onNewProject}><Icon name="Plus" size={16} />New project</button>}
        </div>
      )}
      </div>
      <MindDumpPanel />
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

type Dnd = { draggable: boolean; className: string } & Pick<React.HTMLAttributes<HTMLElement>, "onDragStart" | "onDragOver" | "onDrop" | "onDragEnd">;

function LogPanel({ project: p, tasks, onEdit, dnd, select }: { project: Project; tasks: Task[]; onEdit: (t: Task) => void; dnd: Dnd; select?: ProjectSelection }) {
  const picked = !!select?.ids.has(p.id);
  const open = cardTasks(p.id, tasks);
  const finished = doneToday(p.id, tasks);
  const { done, total } = taskCounts(p.id, tasks);
  const c = useComposer();
  const input = useRef<HTMLInputElement>(null);
  // Tasks show on the card; clicking the title hides or shows them for that card.
  const expanded = !p.card?.collapsed;
  const toggle = () => {
    store.set("projects", (ps) => setCardLayout(ps, p.id, { collapsed: expanded }));
    if (!expanded) requestAnimationFrame(() => input.current?.focus());
  };
  const add = () => {
    const t = c.task({ projectId: p.id });
    if (!t) return;
    store.set("tasks", (ts) => [...ts, t]);
    c.reset();
    input.current?.focus();
  };
  const due = p.deadline && p.status === "active" ? new Date(`${p.deadline}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

  return (
    <article {...dnd} className={`rlog-panel${expanded ? " expanded" : ""}${p.status === "archived" ? " archived" : ""}${select ? " selectable" : ""}${picked ? " selected" : ""}${dnd.className}`} aria-label={p.name} title={dnd.draggable ? "Drag to move" : undefined}
      style={{ "--proj": p.color } as React.CSSProperties}
      onClick={select ? (e) => { if (isBareClick(e.target)) select.toggle(p.id); } : undefined}>
      <header className="rlog-head">
        {select && <input type="checkbox" className="select-box" checked={picked} onChange={() => select.toggle(p.id)} aria-label={`Select ${p.name}`} />}
        <button className="rlog-title" aria-expanded={expanded} onClick={toggle} title={expanded ? "Hide tasks" : "Show tasks"}>
          <span className="grow">{p.name}</span>
          <Icon name="ChevronRight" size={14} className="rlog-chev" />
        </button>
      </header>
      {p.description && <p className="rlog-desc">{p.description}</p>}
      <div className="rlog-sub">
        <span title={total ? `${done} of ${total} tasks done` : undefined}>{open.length} task{open.length === 1 ? "" : "s"}{done ? ` · ${done} done` : ""}{due ? ` · due ${due}` : ""}</span>
        {p.status !== "active" && <span className="badge">{p.status}</span>}
      </div>
      {done > 0 && <div className="rlog-progress"><Bar value={done / total} color={p.color} /></div>}
      <form className="rlog-add-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input ref={input} className="rlog-input" placeholder="Add task…" aria-label={`Add task to ${p.name}`} value={c.text}
          onChange={(e) => c.setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { c.reset(); e.currentTarget.blur(); } }} />
        <button type="submit" className="rlog-plus" aria-label={`Add task to ${p.name}`} title="Add task (Enter)"><Icon name="Plus" size={14} /></button>
      </form>
      <FoundChips found={c.found} onTakeBack={c.takeBack} />
      {expanded && (
        <div className="rlog-tasks">
          <ul className="rlog-pills">
            {open.map((t) => <CardTask key={t.id} task={t} onEdit={onEdit} />)}
            {finished.map((t) => (
              <li key={t.id} className="rlog-pill done">
                <button className="rlog-tick on" onClick={() => toggleTask(t.id)} aria-label={`Mark “${t.title}” not done`} aria-pressed><Icon name="Check" size={11} /></button>
                <span className="rlog-pill-title">{t.title}</span>
                {t.completedAt && <time className="rlog-done-at" dateTime={t.completedAt} title={doneLabel(t.completedAt)}>{timeLabel(t.completedAt)}</time>}
              </li>
            ))}
            {!open.length && !finished.length && <li className="rlog-empty">No open tasks</li>}
          </ul>
          <Link to={`/projects/${p.id}`} className="rlog-open">Open project page<Icon name="ArrowRight" size={12} /></Link>
        </div>
      )}
    </article>
  );
}

/** One open task on a card: checkbox, title, and notes that open in place when the title is clicked. */
function CardTask({ task: t, onEdit }: { task: Task; onEdit: (t: Task) => void }) {
  const [open, setOpen] = useState(false);
  const phone = usePhone();
  const edit = () => (phone ? onEdit(t) : setOpen(true));
  return (
    <li className={`rlog-pill${open ? " open" : ""}`}>
      <button className="rlog-tick" onClick={() => toggleTask(t.id)} aria-label={`Complete “${t.title}”`} />
      <div className="rlog-pill-body">
        {open
          ? <TaskInlineEdit task={t} onClose={() => setOpen(false)} titleClass="task-title-input rlog-pill-title-input" />
          : <button type="button" className="rlog-pill-title" onClick={edit} aria-expanded={false} title="Edit title and details">{t.title}</button>}
        <PlanLine task={t} />
        {!open && t.notes && <button type="button" className="task-notes-preview" onClick={edit} aria-label={`Notes for “${t.title}”: ${t.notes}`}>{t.notes}</button>}
      </div>
      <button className="rlog-more" onClick={() => onEdit(t)} aria-label={`Edit “${t.title}”`} title="All task details"><Icon name="MoreHorizontal" size={14} /></button>
    </li>
  );
}
