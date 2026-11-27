import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { TaskRow, updateTask } from "../../components/TaskRow";
import { DueBadge, PageHead, Panel, Seg } from "../../components/ui";
import { daysUntil, relativeLabel, timeLabel } from "../../core/dates";
import { useOS } from "../../core/os";
import { useCollection } from "../../core/store";
import { needsAttention } from "../projects/util";

export default function Review() {
  const [params, setParams] = useSearchParams();
  const mode = (params.get("mode") as "daily" | "weekly") || "weekly";
  const [tasks] = useCollection("tasks");
  const [projects] = useCollection("projects");
  const [events] = useCollection("events");
  const os = useOS();
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const inbox = tasks.filter((t) => t.status === "inbox");
  const overdue = tasks.filter((t) => t.due && !["done", "trash"].includes(t.status) && daysUntil(t.due) < 0);
  const noNext = projects.filter((p) => p.status === "active" && !tasks.some((t) => t.projectId === p.id && t.status === "next"));
  const waiting = tasks.filter((t) => t.status === "waiting");
  const horizon = mode === "daily" ? 1 : 14;
  const upcoming = events.filter((e) => { const d = daysUntil(e.start); return d >= 0 && d <= horizon; }).sort((a, b) => a.start.localeCompare(b.start));
  const someday = tasks.filter((t) => t.status === "someday");
  const done = tasks.filter((t) => t.status === "done" && t.completedAt && daysUntil(t.completedAt) >= -7);
  const attention = projects.map((p) => ({ p, r: needsAttention(p, tasks) })).filter((x) => x.r.length);
  const todayDue = tasks.filter((t) => t.due && !["done", "trash"].includes(t.status) && daysUntil(t.due) <= 0);

  const steps = mode === "weekly" ? [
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
  return (
    <div className="page">
      <PageHead title={mode === "weekly" ? "Weekly Review" : "Daily Review"} icon="RotateCcw"
        sub={`${progress}/${steps.length} steps complete — get clear, get current, get creative.`}
        actions={<Seg label="Review type" value={mode} onChange={(m) => setParams({ mode: m })} items={[{ id: "daily", label: "Daily", icon: "Sun" }, { id: "weekly", label: "Weekly", icon: "RotateCcw" }]} />} />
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
        <button className="btn btn-primary" disabled={progress < steps.length} onClick={() => os.toast(`${mode === "weekly" ? "Weekly" : "Daily"} review complete`)}>
          <Icon name="CheckCircle2" size={14} />Finish review
        </button>
        <span className="small muted">Voice: “start my weekly review”</span>
      </div>
    </div>
  );
}
