import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { TaskRow, updateTask } from "../../components/TaskRow";
import { TaskEditor } from "../../components/TaskEditor";
import { DueBadge, Empty, PageHead, Panel, Tabs } from "../../components/ui";
import { daysUntil, relativeLabel, uid } from "../../core/dates";
import { store, useCollection } from "../../core/store";
import type { Energy, Task } from "../../core/types";
import { CONTEXTS } from "./Inbox";
import { parseContext } from "../../core/contexts";

type View = "next" | "engage" | "important" | "waiting" | "scheduled" | "deadlines" | "someday" | "reference" | "done";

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

export default function Tasks() {
  const [tasks] = useCollection("tasks");
  const [projects] = useCollection("projects");
  const [params, setParams] = useSearchParams();
  const view = (params.get("view") as View) || "next";
  const setView = (v: View) => setParams({ view: v });
  const [engage, setEngage] = useState({ context: "any", minutes: 60, energy: "medium" as Energy });
  const [newTitle, setNewTitle] = useState("");
  const [editTask, setEditTask] = useState<Task | null>(null);

  const by = (s: Task["status"]) => tasks.filter((t) => t.status === s);
  const next = by("next");
  const counts = {
    next: next.length, important: tasks.filter((t) => t.important && t.status === "next").length, waiting: by("waiting").length,
    scheduled: by("scheduled").length, someday: by("someday").length, reference: by("reference").length, done: by("done").length,
    deadlines: tasks.filter((t) => t.due && !["done", "trash"].includes(t.status)).length,
  };

  const addNext = () => {
    const { title, context } = parseContext(newTitle);
    if (!title) return;
    store.set("tasks", (ts) => [{ id: uid("t"), title, status: "next", createdAt: new Date().toISOString(), source: "user", ...(context ? { context } : {}) }, ...ts]);
    setNewTitle("");
  };

  let body: React.ReactNode;
  if (view === "next") {
    const groups = CONTEXTS.map((c) => ({ c, items: next.filter((t) => (t.context ?? "@anywhere") === c) })).filter((g) => g.items.length);
    body = (
      <div className="grid cols-2">
        {groups.map((g) => (
          <Panel key={g.c} title={<>{g.c} <span className="muted small">{g.items.length}</span></>} icon="Tag" flush>
            <ul className="list">{g.items.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
          </Panel>
        ))}
      </div>
    );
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
  } else if (view === "important") {
    body = <Panel title="Important (decisions, reminders, goals)" icon="Star" flush><ul className="list">{tasks.filter((t) => t.important && t.status !== "trash").map((t) => <TaskRow key={t.id} task={t} />)}</ul></Panel>;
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
    const status = view as Task["status"];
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

  return (
    <div className="page">
      <PageHead title="Tasks" icon="ListChecks" sub="Getting Things Done lists. Habits live separately; projects link to their next actions."
        actions={<div className="row"><input className="input" style={{ width: 280 }} placeholder="New next action… (add @calls etc.)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addNext()} aria-label="New next action" /><button className="btn btn-primary" onClick={addNext}><Icon name="Plus" size={14} />Add</button></div>} />
      <Tabs value={view} onChange={setView} items={[
        { id: "next", label: "Next actions", count: counts.next },
        { id: "engage", label: <><Icon name="Compass" size={13} />Engage</> },
        { id: "important", label: "Important", count: counts.important },
        { id: "waiting", label: "Waiting for", count: counts.waiting },
        { id: "deadlines", label: "Deadlines", count: counts.deadlines },
        { id: "scheduled", label: "Scheduled", count: counts.scheduled },
        { id: "someday", label: "Someday/maybe", count: counts.someday },
        { id: "reference", label: "Reference", count: counts.reference },
        { id: "done", label: "Done", count: counts.done },
      ]} />
      {body}
      {editTask && <TaskEditor task={editTask} onClose={() => setEditTask(null)} />}
    </div>
  );
}
