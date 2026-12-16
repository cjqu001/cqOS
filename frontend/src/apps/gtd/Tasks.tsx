import { useState } from "react";
import { RouteTabs, WORK_TABS } from "../../components/RouteTabs";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { TaskRow, updateTask } from "../../components/TaskRow";
import { TaskEditor } from "../../components/TaskEditor";
import { DueBadge, Empty, Panel } from "../../components/ui";
import { ReorderableTaskList } from "../../components/ReorderableTaskList";
import { MindDumpPanel } from "../projects/MindDumpPanel";
import { daysUntil, relativeLabel } from "../../core/dates";
import { TaskComposer } from "../../components/TaskComposer";
import { taskDay } from "../../core/calendar";
import { Upcoming } from "./Upcoming";
import { Link } from "react-router-dom";
import { store, useCollection } from "../../core/store";
import type { Energy, Task } from "../../core/types";
import { CONTEXTS } from "./Inbox";
import { outsideProjects } from "../../core/taskScope";

type View = "next" | "upcoming" | "engage" | "important" | "waiting" | "scheduled" | "deadlines" | "someday" | "reference" | "done";

/** Engage: rank next actions by fit (context, time, energy) and urgency. Pure, testable. */
export function rankForEngage(tasks: Task[], f: { context: string; minutes: number; energy: Energy }): { task: Task; score: number; why: string[] }[] {
  const energyRank: Record<Energy, number> = { low: 0, medium: 1, high: 2 };
  return tasks
    .filter((t) => t.status === "next")
    .filter((t) => f.context === "any" || !t.context || t.context === f.context || t.context === "@anywhere")
    .filter((t) => !t.minutes || t.minutes <= f.minutes)
    .filter((t) => !t.energy || energyRank[t.energy] <= energyRank[f.energy])
    .map((t) => {
      const why: string[] = [];
      let s = 0;
      if (t.due) {
        const d = daysUntil(t.due);
        if (d <= 0) { s += 50; why.push(d < 0 ? "Overdue deadline" : "Deadline today"); }
        else if (d <= 2) { s += 30; why.push(`Deadline in ${d}d`); }
        else if (d <= 7) { s += 12; why.push(`Deadline in ${d}d`); }
      }
      if (t.priority) { s += (4 - t.priority) * 8; if (t.priority === 1) why.push("High suggested priority"); }
      if (t.minutes && t.minutes <= 15) { s += 4; why.push("Quick win"); }
      if (t.projectId) s += 2;
      return { task: t, score: s, why };
    })
    .sort((a, b) => b.score - a.score);
}

/** One Google-Tasks-style list: "Add a task" on top, drag to reorder, completed tasks folded underneath. */
function TodoList({ title, open, done, showProject, extra }: {
  title: string; open: Task[]; done: Task[]; showProject: boolean;
  /** Set on every task added to this list. */
  extra?: Partial<Task>;
}) {
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  return (
    <section className="gtasks-list" aria-label={title}>
      <h2 className="gtasks-title">{title}</h2>
      {adding
        ? <TaskComposer label={`Add a task to ${title}`} extra={extra} onAdd={(t) => store.set("tasks", (ts) => [t, ...ts])} onClose={() => setAdding(false)} />
        : <button className="gtasks-add" onClick={() => setAdding(true)}><Icon name="Plus" size={16} />Add a task</button>}
      {open.length
        ? <ReorderableTaskList tasks={open} showProject={showProject} />
        : !adding && <p className="gtasks-empty">All tasks complete. Nice work!</p>}
      {done.length > 0 && (
        <div className="gtasks-done">
          <button className="gtasks-done-toggle" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
            <Icon name={showDone ? "ChevronDown" : "ChevronRight"} size={14} />Completed ({done.length})
          </button>
          {showDone && <ul className="list">{done.slice(0, 50).map((t) => <TaskRow key={t.id} task={t} showProject={showProject} />)}</ul>}
        </div>
      )}
    </section>
  );
}

const MORE_VIEWS: { id: View; label: string; icon: string }[] = [
  { id: "engage", label: "What next?", icon: "Compass" },
  { id: "waiting", label: "Waiting for", icon: "Hourglass" },
  { id: "deadlines", label: "Deadlines", icon: "Flag" },
  { id: "scheduled", label: "Scheduled", icon: "CalendarDays" },
  { id: "someday", label: "Someday / maybe", icon: "Sparkles" },
  { id: "reference", label: "Reference", icon: "Library" },
];

export default function Tasks() {
  const [tasks] = useCollection("tasks");
  const [projects] = useCollection("projects");
  const [params, setParams] = useSearchParams();
  const view = params.get("view") || "next";
  const setView = (v: string) => setParams({ view: v });
  const [engage, setEngage] = useState({ context: "any", minutes: 60, energy: "medium" as Energy });
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [moreOpen, setMoreOpen] = useState(MORE_VIEWS.some((m) => m.id === view));

  const by = (s: Task["status"]) => tasks.filter((t) => t.status === s);
  const next = by("next");
  const mine = outsideProjects(next, projects);
  const done = by("done").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const counts: Record<string, number> = {
    waiting: by("waiting").length, scheduled: by("scheduled").length, someday: by("someday").length, reference: by("reference").length,
    deadlines: tasks.filter((t) => t.due && !["done", "trash"].includes(t.status)).length,
  };
  const inbox = by("inbox").length;
  const dated = tasks.filter((t) => ["inbox", "next", "waiting", "scheduled"].includes(t.status) && (taskDay(t) || t.due)).length;

  let body: React.ReactNode;
  if (view === "next") {
    body = <TodoList title="My Tasks" open={mine} done={outsideProjects(done, projects)} showProject={false} />;
  } else if (view === "upcoming") {
    body = <Upcoming />;
  } else if (view === "important") {
    body = <TodoList title="Starred" open={mine.filter((t) => t.important)} done={outsideProjects(done, projects).filter((t) => t.important)} showProject={false} extra={{ important: true }} />;
  } else if (view.startsWith("project:")) {
    const p = projects.find((x) => `project:${x.id}` === view);
    body = p
      ? <TodoList title={p.name} open={next.filter((t) => t.projectId === p.id)} done={done.filter((t) => t.projectId === p.id)} showProject={false} extra={{ projectId: p.id }} />
      : <Empty>That list no longer exists.</Empty>;
  } else if (view === "engage") {
    const ranked = rankForEngage(tasks, engage);
    body = (
      <div className="grid main-side">
        <Panel title="Suggested next actions" icon="Compass" flush footer={<><Icon name="Flag" size={12} /> = hard deadline (real consequence) · “suggested priority” is a recommendation you can override</>}>
          <ul className="list">
            {ranked.map(({ task, why }, i) => (
              <li key={task.id} className="list-row">
                <span className="num muted small" style={{ width: 18 }}>{i + 1}</span>
                <div className="grow">
                  <div className="truncate">{task.title}</div>
                  <div className="tiny muted">{why.join(" · ") || "Fits your current context"}</div>
                </div>
                <span className="tiny muted">{task.context} · {task.minutes ?? "?"}m · {task.energy ?? "—"}</span>
                <DueBadge due={task.due} />
                <button className="btn btn-sm" onClick={() => updateTask(task.id, { status: "done", completedAt: new Date().toISOString() })}>Done</button>
              </li>
            ))}
          </ul>
          {!ranked.length && <Empty>Nothing fits those filters. Try more time or a different context.</Empty>}
        </Panel>
        <Panel title="Right now I have…" icon="Filter">
          <div className="col">
            <label className="field"><span>Context</span><select className="select" value={engage.context} onChange={(e) => setEngage({ ...engage, context: e.target.value })}><option value="any">Anywhere</option>{CONTEXTS.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="field"><span>Time available: {engage.minutes} min</span><input type="range" min={5} max={180} step={5} value={engage.minutes} onChange={(e) => setEngage({ ...engage, minutes: Number(e.target.value) })} /></label>
            <label className="field"><span>Energy</span>
              <div className="seg">{(["low", "medium", "high"] as Energy[]).map((en) => <button key={en} aria-pressed={engage.energy === en} onClick={() => setEngage({ ...engage, energy: en })}>{en}</button>)}</div>
            </label>
            <p className="tiny muted">Voice: “what should I work on next?” opens this view.</p>
          </div>
        </Panel>
      </div>
    );
  } else if (view === "deadlines") {
    const items = tasks.filter((t) => t.due && !["done", "trash"].includes(t.status)).sort((a, b) => a.due!.localeCompare(b.due!));
    body = <Panel title="Hard deadlines" icon="Flag" flush><ul className="list">{items.map((t) => <TaskRow key={t.id} task={t} />)}</ul></Panel>;
  } else if (view === "waiting") {
    body = (
      <Panel title="Waiting for" icon="Hourglass" flush>
        <ul className="list">
          {by("waiting").map((t) => (
            <li key={t.id} className="list-row">
              <Icon name="User" size={14} className="muted" />
              <div className="grow"><div className="truncate">{t.title}</div><div className="tiny muted">{t.waitingOn} · delegated {relativeLabel(t.createdAt)} · {projects.find((p) => p.id === t.projectId)?.name ?? "No project"}</div></div>
              <DueBadge due={t.due} />
              <button className="btn btn-sm" onClick={() => updateTask(t.id, { status: "next", title: `Follow up: ${t.title}`, context: "@calls" })}>Follow up</button>
              <button className="btn btn-sm" onClick={() => updateTask(t.id, { status: "done", completedAt: new Date().toISOString() })}>Received</button>
            </li>
          ))}
        </ul>
      </Panel>
    );
  } else {
    const status = (view === "done" ? "done" : view) as Task["status"];
    const items = by(status).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
    body = (
      <Panel title={{ scheduled: "Scheduled / deferred", someday: "Someday / maybe", reference: "Reference", done: "Completed" }[status as string] ?? status} icon="List" flush>
        <ul className="list">
          {items.map((t) => (status === "done" ? <TaskRow key={t.id} task={t} /> : (
            <li key={t.id} className="list-row">
              <button type="button" className="task-title grow truncate" title="Edit task" onClick={() => setEditTask(t)}>{t.title}</button>
              {t.deferUntil && <span className="badge">from {relativeLabel(t.deferUntil)}</span>}
              {status !== "reference" && <button className="btn btn-sm" onClick={() => updateTask(t.id, { status: "next" })}>Make next action</button>}
            </li>
          )))}
        </ul>
        {!items.length && <Empty>Empty</Empty>}
      </Panel>
    );
  }

  const navItem = (id: string, label: React.ReactNode, icon: string, count?: number) => (
    <button key={id} className={`gtasks-nav-item${view === id ? " active" : ""}`} aria-current={view === id ? "page" : undefined} onClick={() => setView(id)}>
      <Icon name={icon} size={15} /><span className="grow truncate">{label}</span>{count ? <span className="gtasks-count">{count}</span> : null}
    </button>
  );

  return (
    <div className="page tasks-page">
      <RouteTabs tabs={WORK_TABS} />
      <div className="gtasks">
        <nav className="gtasks-nav" aria-label="Task lists">
          {navItem("next", "My tasks", "CheckCircle2", mine.length)}
          {navItem("upcoming", "Upcoming", "CalendarDays", dated)}
          {navItem("important", "Starred", "Star", mine.filter((t) => t.important).length)}
          {inbox > 0 && <Link className="gtasks-nav-item" to="/inbox"><Icon name="Inbox" size={15} /><span className="grow truncate">Inbox</span><span className="gtasks-count">{inbox}</span></Link>}
          <button className="gtasks-nav-label gtasks-nav-more" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
            <Icon name={moreOpen ? "ChevronDown" : "ChevronRight"} size={12} />More
          </button>
          {moreOpen && MORE_VIEWS.map((m) => navItem(m.id, m.label, m.icon, counts[m.id]))}
        </nav>
        <div className="gtasks-main">{body}</div>
        <MindDumpPanel noteOnly />
      </div>
      {editTask && <TaskEditor task={editTask} onClose={() => setEditTask(null)} />}
    </div>
  );
}
