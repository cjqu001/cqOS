import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { TaskRow, updateTask } from "../../components/TaskRow";
import { DueBadge, PageHead, Panel, Seg } from "../../components/ui";
import { daysUntil, relativeLabel, timeLabel } from "../../core/dates";
import { useOS } from "../../core/os";
import { useCollection } from "../../core/store";
import { needsAttention } from "../projects/util";

/** Personal copy served from frontend/public/private (git-ignored, never in the public demo). */
const MOTIVATION_PDF = "private/Monthly_Motivation.pdf";

/** Days left in the current month (0 on the last day). */
function monthDaysLeft(today = new Date()): number {
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return last.getDate() - today.getDate();
}

export default function Review() {
  const [params, setParams] = useSearchParams();
  const mode = (params.get("mode") as "daily" | "weekly" | "monthly") || "weekly";
  const [tasks] = useCollection("tasks");
  const [projects] = useCollection("projects");
  const [groups] = useCollection("projectGroups");
  const [events] = useCollection("events");
  const os = useOS();
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const inbox = tasks.filter((t) => t.status === "inbox");
  const overdue = tasks.filter((t) => t.due && !["done", "trash"].includes(t.status) && daysUntil(t.due) < 0);
  const noNext = projects.filter((p) => p.status === "active" && !tasks.some((t) => t.projectId === p.id && t.status === "next"));
  const waiting = tasks.filter((t) => t.status === "waiting");
  const horizon = mode === "daily" ? 1 : mode === "weekly" ? 14 : 31;
  const upcoming = events.filter((e) => { const d = daysUntil(e.start); return d >= 0 && d <= horizon; }).sort((a, b) => a.start.localeCompare(b.start));
  const someday = tasks.filter((t) => t.status === "someday");
  const done = tasks.filter((t) => t.status === "done" && t.completedAt && daysUntil(t.completedAt) >= -7);
  const attention = projects.map((p) => ({ p, r: needsAttention(p, tasks) })).filter((x) => x.r.length);
  const todayDue = tasks.filter((t) => t.due && !["done", "trash"].includes(t.status) && daysUntil(t.due) <= 0);

  const active = projects.filter((p) => p.status === "active");
  const goals = [...groups].sort((a, b) => a.order - b.order).map((g) => ({ g, n: active.filter((p) => p.groupId === g.id).length }));
  const lastDone = (pid: string) => tasks.filter((t) => t.projectId === pid && t.status === "done" && t.completedAt).map((t) => daysUntil(t.completedAt!)).sort((a, b) => b - a)[0];
  const stale = active.filter((p) => { const d = lastDone(p.id); return d === undefined ? daysUntil(p.start) < -30 : d < -30; });
  const parked = projects.filter((p) => p.status === "on-hold" || p.status === "someday");
  const doneMonth = tasks.filter((t) => t.status === "done" && t.completedAt && daysUntil(t.completedAt) >= -30);
  const focus = [...active].sort((a, b) => a.priority - b.priority).slice(0, 3);
  const monthEndsIn = monthDaysLeft();

  const steps = mode === "monthly" ? [
    { id: "motivation", title: "Monthly motivation: re-read, then reflect", count: 3, icon: "BookOpen", body: <>
      <ul className="list">
        <li className="list-row small">Am I working on the right things? Direction matters more than speed.</li>
        <li className="list-row small">What can I drop so a few high-conviction bets get my best time?</li>
        <li className="list-row small">What big, new or slightly risky thing am I doing this year?</li>
      </ul>
      <a href={MOTIVATION_PDF} target="_blank" rel="noreferrer" className="btn btn-sm" style={{ margin: 8 }}><Icon name="FileText" size={14} />Open Monthly Motivation (PDF)</a>
    </> },
    { id: "goals", title: "Goals: each one has an active project?", count: goals.filter((x) => x.n === 0).length, icon: "Target", body: <><ul className="list">{goals.map(({ g, n }) => <li key={g.id} className="list-row small"><span className="grow">{g.name}</span>{n === 0 ? <span className="badge amber">No active project</span> : <span className="tiny muted">{n} active</span>}</li>)}</ul><Link to="/projects" className="btn btn-sm" style={{ margin: 8 }}>Open projects</Link></> },
    { id: "stale", title: "Active projects with no progress in 30 days", count: stale.length, icon: "Hourglass", body: <ul className="list">{stale.map((p) => <li key={p.id} className="list-row small"><i className="dot" style={{ background: p.color }} /><Link to={`/projects/${p.id}`} className="grow">{p.name}</Link><span className="tiny muted">Recommit, put on hold, or drop</span></li>)}</ul> },
    { id: "parked", title: "On hold / someday projects: activate or drop?", count: parked.length, icon: "Archive", body: <ul className="list">{parked.map((p) => <li key={p.id} className="list-row small"><Link to={`/projects/${p.id}`} className="grow">{p.name}</Link><span className="badge">{p.status}</span></li>)}</ul> },
    { id: "someday", title: "Someday / maybe tasks: anything to activate?", count: someday.length, icon: "Sparkles", body: <ul className="list">{someday.map((t) => <li key={t.id} className="list-row small"><span className="grow">{t.title}</span><button className="btn btn-sm" onClick={() => updateTask(t.id, { status: "next" })}>Activate</button></li>)}</ul> },
    { id: "calendar", title: "Calendar: next 30 days", count: upcoming.length, icon: "CalendarDays", body: <ul className="list">{upcoming.map((e) => <li key={e.id} className="list-row small"><span style={{ width: 80 }} className="muted">{relativeLabel(e.start)}</span><span className="grow">{e.title}</span></li>)}</ul> },
    { id: "wins", title: "Completed in the last 30 days", count: doneMonth.length, icon: "CheckCircle2", body: <ul className="list">{doneMonth.map((t) => <TaskRow key={t.id} task={t} />)}</ul> },
    { id: "focus", title: "Next month's focus: top 3 projects", count: focus.length, icon: "Star", body: <><ul className="list">{focus.map((p) => <li key={p.id} className="list-row small"><i className="dot" style={{ background: p.color }} /><Link to={`/projects/${p.id}`} className="grow">{p.name}</Link><span className="tiny muted">Priority {p.priority}</span></li>)}</ul><p className="small muted" style={{ margin: 8 }}>Set priority 1 on the three that matter most this month.</p></> },
  ] : mode === "weekly" ? [
    { id: "inbox", title: "Get clear: process inbox to zero", count: inbox.length, icon: "Inbox", body: <><ul className="list">{inbox.slice(0, 5).map((t) => <li key={t.id} className="list-row small">{t.title}</li>)}</ul><Link to="/inbox" className="btn btn-sm" style={{ margin: 8 }}>Open inbox</Link></> },
    { id: "overdue", title: "Overdue commitments", count: overdue.length, icon: "AlertTriangle", body: <ul className="list">{overdue.map((t) => <TaskRow key={t.id} task={t} />)}</ul> },
    { id: "projects", title: "Projects without a next action", count: noNext.length, icon: "Compass", body: <ul className="list">{noNext.map((p) => <li key={p.id} className="list-row small"><i className="dot" style={{ background: p.color }} /><Link to={`/projects/${p.id}`} className="grow">{p.name}</Link><span className="tiny muted">{p.outcome}</span></li>)}</ul> },
    { id: "attention", title: "Projects requiring attention", count: attention.length, icon: "Flag", body: <ul className="list">{attention.map(({ p, r }) => <li key={p.id} className="list-row small"><Link to={`/projects/${p.id}`} className="grow">{p.name}</Link>{r.map((x) => <span key={x} className="badge amber">{x}</span>)}</li>)}</ul> },
    { id: "waiting", title: "Waiting-for: follow up?", count: waiting.length, icon: "Hourglass", body: <ul className="list">{waiting.map((t) => <li key={t.id} className="list-row small"><span className="grow">{t.waitingOn} — {t.title}</span><DueBadge due={t.due} /><button className="btn btn-sm" onClick={() => updateTask(t.id, { status: "next", title: `Follow up: ${t.title}` })}>Follow up</button></li>)}</ul> },
    { id: "calendar", title: "Calendar: next 2 weeks", count: upcoming.length, icon: "CalendarDays", body: <ul className="list">{upcoming.map((e) => <li key={e.id} className="list-row small"><span style={{ width: 80 }} className="muted">{relativeLabel(e.start)}</span><span className="num muted" style={{ width: 64 }}>{timeLabel(e.start)}</span><span className="grow">{e.title}</span></li>)}</ul> },
    { id: "someday", title: "Someday / maybe: anything to activate?", count: someday.length, icon: "Sparkles", body: <ul className="list">{someday.map((t) => <li key={t.id} className="list-row small"><span className="grow">{t.title}</span><button className="btn btn-sm" onClick={() => updateTask(t.id, { status: "next" })}>Activate</button></li>)}</ul> },
    { id: "done", title: "Completed this week", count: done.length, icon: "CheckCircle2", body: <ul className="list">{done.map((t) => <TaskRow key={t.id} task={t} />)}</ul> },
  ] : [
    { id: "calendar", title: "Today’s calendar", count: upcoming.length, icon: "CalendarDays", body: <ul className="list">{upcoming.map((e) => <li key={e.id} className="list-row small"><span className="num muted" style={{ width: 64 }}>{timeLabel(e.start)}</span><span className="grow">{e.title}</span></li>)}</ul> },
    { id: "due", title: "Due today or overdue", count: todayDue.length, icon: "Flag", body: <ul className="list">{todayDue.map((t) => <TaskRow key={t.id} task={t} />)}</ul> },
    { id: "inbox", title: "Quick inbox pass", count: inbox.length, icon: "Inbox", body: <Link to="/inbox" className="btn btn-sm" style={{ margin: 8 }}>Clarify {inbox.length} items</Link> },
    { id: "top3", title: "Pick today’s top 3", count: 3, icon: "Target", body: <ul className="list">{tasks.filter((t) => t.status === "next" && t.priority === 1).slice(0, 3).map((t) => <TaskRow key={t.id} task={t} />)}</ul> },
    { id: "waiting", title: "Waiting-for due today", count: waiting.filter((t) => t.due && daysUntil(t.due) <= 0).length, icon: "Hourglass", body: <ul className="list">{waiting.filter((t) => t.due && daysUntil(t.due) <= 0).map((t) => <li key={t.id} className="list-row small">{t.waitingOn} — {t.title}</li>)}</ul> },
  ];

  const progress = steps.filter((s) => checked[s.id]).length;
  const label = mode === "monthly" ? "Monthly" : mode === "weekly" ? "Weekly" : "Daily";
  return (
    <div className="page">
      <PageHead title={`${label} Review`} icon="RotateCcw"
        sub={`${progress}/${steps.length} steps complete — ${mode === "monthly" ? "goals, commitments and direction." : "get clear, get current, get creative."}`}
        actions={<Seg label="Review type" value={mode} onChange={(m) => { setChecked({}); setParams({ mode: m }); }} items={[{ id: "daily", label: "Daily", icon: "Sun" }, { id: "weekly", label: "Weekly", icon: "RotateCcw" }, { id: "monthly", label: "Monthly", icon: "Calendar" }]} />} />
      {mode === "weekly" && monthEndsIn <= 7 && (
        <div className="row small" style={{ marginBottom: 12 }}>
          <Icon name="Calendar" size={14} />
          <span className="grow">The month ends {monthEndsIn === 0 ? "today" : `in ${monthEndsIn} day${monthEndsIn > 1 ? "s" : ""}`}. Add the monthly review to this week's review.</span>
          <button className="btn btn-sm" onClick={() => { setChecked({}); setParams({ mode: "monthly" }); }}>Start monthly review</button>
        </div>
      )}
      <div className="grid cols-2">
        {steps.map((s, i) => (
          <Panel key={s.id} flush title={<>{s.title} <span className="muted small">{s.count}</span></>} icon={s.icon}
            actions={<label className="check small"><input type="checkbox" checked={!!checked[s.id]} onChange={(e) => setChecked({ ...checked, [s.id]: e.target.checked })} />Step {i + 1} done</label>}
            style={{ opacity: checked[s.id] ? 0.6 : 1 }}>
            {s.body}
          </Panel>
        ))}
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn btn-primary" disabled={progress < steps.length} onClick={() => os.toast(`${label} review complete`)}>
          <Icon name="CheckCircle2" size={14} />Finish review
        </button>
        <span className="small muted">Voice: “start my {label.toLowerCase()} review”</span>
      </div>
    </div>
  );
}
