import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { HabitWidget } from "../../components/HabitWidget";
import { MonthlyReadingBanner, MonthlyReadingButton } from "../../components/MonthlyReading";
import { TaskRow, kindIcon } from "../../components/TaskRow";
import { Avatars, Bar, DueBadge, Panel, SourceBadge } from "../../components/ui";
import { buildBriefing } from "../../core/briefing";
import { useHabitFeed } from "../../core/habitFeed";
import { agoLabel, daysUntil, greeting, relativeLabel, timeLabel } from "../../core/dates";
import { useOS } from "../../core/os";
import { useCollection, useSettings } from "../../core/store";
import { speak } from "../../core/voice";
import { ROUTES } from "../../core/commands";
import { projectProgress } from "../projects/util";
import { outsideProjects } from "../../core/taskScope";

export default function Today() {
  const [tasks] = useCollection("tasks");
  const [events] = useCollection("events");
  const [emails] = useCollection("emails");
  const [projects] = useCollection("projects");
  const habitFeed = useHabitFeed();
  const habits = habitFeed.habits;
  const [apps] = useCollection("apps");
  const [files] = useCollection("files");
  const [refs] = useCollection("references");
  const [recent] = useCollection("recent");
  const [settings] = useSettings();
  const os = useOS();
  const [params] = useSearchParams();
  const briefing = useMemo(() => buildBriefing({ tasks, events, emails, projects, habits }), [tasks, events, emails, projects, habits]);

  // Work to do lists tasks outside projects; project tasks live on their project.
  const work = outsideProjects(tasks, projects)
    .filter((t) => t.status === "next" && !t.important)
    .sort((a, b) => (a.due ? daysUntil(a.due) : 99) - (b.due ? daysUntil(b.due) : 99) || (a.priority ?? 3) - (b.priority ?? 3));
  const doneToday = tasks.filter((t) => t.status === "done" && t.completedAt && new Date(t.completedAt).toDateString() === new Date().toDateString());
  const important = tasks.filter((t) => t.important && t.status !== "trash" && (t.status !== "done" || doneToday.includes(t)))
    .sort((a, b) => Number(!!b.decision) - Number(!!a.decision) || (a.due ? daysUntil(a.due) : 99) - (b.due ? daysUntil(b.due) : 99));
  const today = new Date().toDateString();
  const todays = events.filter((e) => new Date(e.start).toDateString() === today).sort((a, b) => a.start.localeCompare(b.start));
  const upcoming = events.filter((e) => new Date(e.start) > new Date() && new Date(e.start).toDateString() !== today).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);
  const waiting = tasks.filter((t) => t.status === "waiting");
  const inbox = tasks.filter((t) => t.status === "inbox");
  const active = projects.filter((p) => p.status === "active").sort((a, b) => a.priority - b.priority);
  const deadlines = [
    ...tasks.filter((t) => t.due && !["done", "trash"].includes(t.status)).map((t) => ({ id: t.id, title: t.title, due: t.due!, kind: "Task" })),
    ...projects.flatMap((p) => p.milestones.filter((m) => !m.done).map((m) => ({ id: m.id, title: `${m.title} — ${p.name}`, due: m.date, kind: "Milestone" }))),
  ].filter((d) => daysUntil(d.due) <= 21).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 7);
  const favorites = apps.filter((a) => a.favorite).sort((a, b) => a.order - b.order);
  const recentFiles = files.filter((f) => f.lastOpened).sort((a, b) => b.lastOpened!.localeCompare(a.lastOpened!)).slice(0, 5);
  const unread = emails.filter((e) => e.unread).sort((a, b) => (a.priority === "high" ? -1 : 0) - (b.priority === "high" ? -1 : 0) || b.received.localeCompare(a.received));
  const finance = apps.find((a) => a.id === "finance");
  const habitApp = apps.find((a) => a.id === "habits");

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{greeting()}, {settings.displayName}</h1>
          <p className="sub">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · {todays.length} events · {work.length} next actions · {inbox.length} to clarify</p>
        </div>
        <div className="actions">
          <MonthlyReadingButton />
          <button className="btn" onClick={() => speak(briefing.spoken)}><Icon name="Volume2" size={14} />Read briefing</button>
          <Link className="btn" to="/review?mode=daily"><Icon name="Sun" size={14} />Daily review</Link>
          <button className="btn btn-primary" onClick={() => os.setCaptureOpen(true)}><Icon name="Plus" size={14} />Capture</button>
        </div>
      </header>

      <MonthlyReadingBanner />

      {/* Priority row: 1 Habits · 2 Work · 3 Important — order is fixed by design */}
      <div className="grid dash-priorities" style={{ marginBottom: "var(--gap)" }}>
        <Panel prio={1} title="Habits" to="/habits" id="p-habits"
          actions={<><SourceBadge source={habitFeed.state === "live" ? "live" : "mock"} />{habitApp?.url && <button className="icon-btn sm" onClick={() => os.openApp(habitApp)} title="Open habit tracker"><Icon name="ExternalLink" size={13} /></button>}</>}
          footer={<HabitFooter feed={habitFeed} />}>
          {habitFeed.state === "loading"
            ? <div className="small muted">Reading your Habit Tracker…</div>
            : <HabitWidget habits={habits} live={habitFeed.state === "live"} onOpen={habitApp?.url ? () => os.openApp(habitApp) : undefined} />}
        </Panel>

        <Panel prio={2} title={<>Work to do <span className="muted small">{work.length}</span></>} to="/tasks" id="p-work" flush
          actions={<Link className="btn btn-ghost btn-sm" to="/tasks?view=engage"><Icon name="Compass" size={13} />What next?</Link>}
          footer={<>{doneToday.length} completed today · deadlines shown with <Icon name="Flag" size={11} /> are real; order otherwise follows suggested priority</>}>
          <ul className="list">
            {work.slice(0, 9).map((t) => <TaskRow key={t.id} task={t} />)}
          </ul>
          {todays.length > 0 && (
            <div style={{ padding: "8px 12px", borderTop: "1px solid var(--border)", background: "var(--surface-2)" }} className="small">
              <span className="muted">Work commitments today: </span>
              {todays.filter((e) => !e.calendar.startsWith("Google")).map((e) => `${timeLabel(e.start)} ${e.title}`).join(" · ")}
            </div>
          )}
        </Panel>

        <Panel prio={3} title="Important" id="p-important" flush to="/tasks?view=important"
          footer={<>Decisions, reminders and goals that aren’t urgent work</>}>
          <ul className="list">
            {important.map((t) => <TaskRow key={t.id} task={t} />)}
          </ul>
          <div style={{ padding: "8px 12px", borderTop: "1px solid var(--border)" }}>
            <div className="tiny muted" style={{ marginBottom: 4, textTransform: "uppercase", letterSpacing: ".05em", fontWeight: 600 }}>Goals this quarter</div>
            {[
              { label: "Submit telehealth manuscript", v: 0.72 },
              { label: "Write 3 blog posts", v: 0.33 },
              { label: "Strength training 3×/week", v: 0.6 },
            ].map((g) => (
              <div key={g.label} style={{ marginBottom: 6 }}>
                <div className="row small"><span className="grow truncate">{g.label}</span><span className="num muted">{Math.round(g.v * 100)}%</span></div>
                <Bar value={g.v} />
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Launcher strip — always one click away, never above the priorities */}
      <section className="panel" style={{ marginBottom: "var(--gap)" }} aria-label="Favorite applications">
        <div className="row" style={{ padding: "8px 10px", gap: 6, overflowX: "auto" }}>
          <span className="small muted" style={{ fontWeight: 600, paddingRight: 4, whiteSpace: "nowrap" }}><Icon name="Star" size={12} /> Favorites</span>
          {favorites.map((a) => (
            <button key={a.id} className="btn btn-ghost btn-sm" onClick={() => os.openApp(a)} title={a.description}>
              <Icon name={a.icon} size={14} />{a.name}{!a.url && !a.route && <span className="badge amber" style={{ height: 16 }}>set URL</span>}
            </button>
          ))}
          <Link to="/launcher" className="btn btn-sm" style={{ marginLeft: "auto" }}><Icon name="LayoutGrid" size={13} />All apps</Link>
        </div>
      </section>

      <div className="grid dash-row-2" style={{ marginBottom: "var(--gap)" }}>
        <Panel icon="Sparkles" title="Morning briefing" className={params.get("briefing") ? "flash" : ""}
          actions={<span className="badge" title="Built deterministically from local data; local LLM prose arrives in Phase 6">Local · rule-based</span>}>
          <ul className="list col" style={{ gap: 7 }}>
            {briefing.lines.map((l, i) => (
              <li key={i} className="row small" style={{ alignItems: "flex-start" }}>
                <Icon name={l.icon} size={14} className={l.tone ? "" : "muted"} />
                <span style={{ color: l.tone ? `var(--${l.tone})` : undefined }}>{l.text}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel icon="CalendarDays" title="Today’s calendar" to="/calendar" flush actions={<SourceBadge source="mock" />}>
          <ul className="list">
            {todays.map((e) => {
              const now = Date.now();
              const live = new Date(e.start).getTime() <= now && new Date(e.end).getTime() > now;
              return (
                <li key={e.id} className="list-row" style={{ opacity: new Date(e.end).getTime() < now ? 0.5 : 1 }}>
                  <span className="num small" style={{ width: 62, fontWeight: 600 }}>{timeLabel(e.start)}</span>
                  <i className="dot" style={{ background: e.calendar.startsWith("Google") ? "var(--blue)" : "var(--accent)" }} />
                  <span className="grow truncate">{e.title}</span>
                  {live && <span className="badge red">Now</span>}
                </li>
              );
            })}
            {upcoming.map((e) => (
              <li key={e.id} className="list-row muted">
                <span className="small" style={{ width: 62 }}>{relativeLabel(e.start)}</span>
                <span className="grow truncate small">{e.title}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel icon="Mail" title={<>Email <span className="muted small">{unread.length} unread · 6 accounts</span></>} to="/email" flush actions={<SourceBadge source="mock" />}>
          <ul className="list">
            {unread.slice(0, 6).map((e) => (
              <li key={e.id} className="list-row clickable" onClick={() => os.run("open email")}>
                {e.priority === "high" ? <i className="dot" style={{ background: "var(--red)" }} title="High priority" /> : <i className="dot" style={{ background: "transparent" }} />}
                <div className="grow">
                  <div className="truncate small" style={{ fontWeight: 600 }}>{e.from}</div>
                  <div className="truncate small dim">{e.subject}</div>
                </div>
                <span className="meta tiny">{agoLabel(e.received)}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel icon="FolderKanban" title="Active projects" to="/projects" flush>
          <ul className="list">
            {active.slice(0, 6).map((p) => {
              const prog = projectProgress(p, tasks);
              const nextAction = tasks.find((t) => t.projectId === p.id && t.status === "next");
              return (
                <li key={p.id} className="list-row">
                  <i className="dot" style={{ background: p.color }} />
                  <div className="grow">
                    <Link to={`/projects/${p.id}`} className="truncate small" style={{ fontWeight: 600, color: "var(--text)", display: "block" }}>{p.name}</Link>
                    <div className="tiny truncate" style={{ color: nextAction ? "var(--text-3)" : "var(--amber)" }}>{nextAction ? `Next: ${nextAction.title}` : "⚠ No next action"}</div>
                  </div>
                  <div style={{ width: 54 }}><Bar value={prog} color={p.color} /></div>
                  <Avatars ids={p.collaborators} max={2} />
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className="grid dash-row-3">
        <Panel icon="Hourglass" title={<>Waiting for <span className="muted small">{waiting.length}</span></>} to="/tasks?view=waiting" flush>
          <ul className="list">
            {waiting.map((t) => (
              <li key={t.id} className="list-row">
                <div className="grow">
                  <div className="truncate small">{t.title}</div>
                  <div className="tiny muted">{t.waitingOn} · since {relativeLabel(t.createdAt)}</div>
                </div>
                <DueBadge due={t.due} />
              </li>
            ))}
          </ul>
        </Panel>

        <Panel icon="Flag" title="Upcoming deadlines" flush>
          <ul className="list">
            {deadlines.map((d) => (
              <li key={d.id} className="list-row">
                <span className="badge outline tiny" style={{ width: 70, justifyContent: "center" }}>{d.kind}</span>
                <span className="grow truncate small">{d.title}</span>
                <DueBadge due={d.due} />
              </li>
            ))}
          </ul>
        </Panel>

        <Panel icon="Inbox" title={<>GTD inbox <span className="muted small">{inbox.length} to clarify</span></>} to="/inbox" flush
          actions={<Link to="/inbox" className="btn btn-sm">Process</Link>}>
          <ul className="list">
            {inbox.slice(0, 6).map((t) => (
              <li key={t.id} className="list-row">
                <Icon name={kindIcon(t.kind)} size={14} className="muted" />
                <span className="grow truncate small">{t.title}</span>
                <span className="meta tiny">{agoLabel(t.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel icon="FileText" title="Recent documents" to="/files" flush>
          <ul className="list">
            {recentFiles.map((f) => (
              <li key={f.id} className="list-row">
                <Icon name={f.kind === "xlsx" || f.kind === "csv" ? "FileSpreadsheet" : f.kind === "image" ? "FileImage" : "FileText"} size={14} className="muted" />
                <span className="grow truncate small">{f.name}</span>
                <span className="meta tiny">{agoLabel(f.lastOpened!)}</span>
              </li>
            ))}
          </ul>
          <div className="tiny muted" style={{ padding: "6px 12px", borderTop: "1px solid var(--border)" }}>
            Recently visited: {recent.slice(1, 5).map((p) => ROUTES.find((r) => r.path === p)?.title ?? p).join(" · ") || "—"}
          </div>
        </Panel>

        <Panel icon="Microscope" title="Research activity" to="/research" flush>
          <ul className="list">
            <li className="list-row small"><Icon name="PenLine" size={14} className="muted" /><span className="grow truncate">Manuscript: Results drafted · 2 open comments</span></li>
            <li className="list-row small"><Icon name="Library" size={14} className="muted" /><span className="grow truncate">{refs.filter((r) => !r.read).length} unread references in Zotero</span></li>
            <li className="list-row small"><Icon name="Filter" size={14} className="muted" /><span className="grow truncate">Scoping review: 186/412 screened</span></li>
            <li className="list-row small"><Icon name="Database" size={14} className="muted" /><span className="grow truncate">Table 2 uploaded by Ben · {agoLabel(projects[0].activity[0].at)}</span></li>
          </ul>
        </Panel>

        <Panel icon="Wallet" title="Finances" to="/finances"
          footer={<>Your existing dashboard stays the source of truth</>}>
          <div className="col" style={{ gap: 10 }}>
            <p className="small dim">CQ OS links to your financial dashboard rather than rebuilding it. A summary widget can be added once it exposes an API.</p>
            <button className="btn" onClick={() => finance && os.openApp(finance)}><Icon name="ExternalLink" size={14} />Open financial dashboard</button>
            {!finance?.url && <span className="tiny" style={{ color: "var(--amber)" }}>URL not set yet — <Link to="/launcher?configure=finance">configure</Link></span>}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function HabitFooter({ feed }: { feed: ReturnType<typeof useHabitFeed> }) {
  if (feed.state === "live") {
    const at = feed.fetchedAt ? new Date(feed.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    return <><Icon name="Link2" size={12} />Live from your Habit Tracker{feed.profile && feed.profile !== "CQ" ? <> · profile <Link to="/settings?tab=integrations">{feed.profile}</Link></> : null} · edits save straight to it · updated {at}</>;
  }
  if (feed.state === "unavailable") return <><Icon name="AlertTriangle" size={12} />{feed.error} — showing mock habits · <Link to="/launcher?configure=habits">Check the launcher URL</Link></>;
  if (feed.state === "loading") return <><Icon name="Link2" size={12} />Connecting to Habit Tracker…</>;
  return <><Icon name="Link2" size={12} />Habit Tracker adapter · mock data until the backend runs and a URL is set in <Link to="/launcher?configure=habits">Launcher</Link></>;
}
