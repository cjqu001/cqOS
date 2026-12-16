import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { LiveCell, toggleHabit, useHabitEditor } from "../../components/HabitWidget";
import { MockBanner, PageHead, Panel, SourceBadge } from "../../components/ui";
import { useHabitFeed } from "../../core/habitFeed";
import { isoDate, lastNDays, parseDate } from "../../core/dates";
import { useOS } from "../../core/os";
import { useCollection } from "../../core/store";

export function EmbeddedApp({ url, title, height = 640 }: { url: string; title: string; height?: number }) {
  return (
    <div className="panel" style={{ overflow: "hidden" }}>
      <div className="panel-head"><h2><Icon name="Monitor" size={14} className="muted" />{title} (embedded)</h2>
        <div className="panel-actions"><a className="btn btn-sm" href={url} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={13} />Open full app</a></div></div>
      <iframe src={url} title={title} style={{ width: "100%", height, border: 0, borderTop: "1px solid var(--border)", background: "var(--surface)" }} />
      <div className="panel-foot">If this area stays blank, the app forbids framing (X-Frame-Options/CSP). Use “Open full app” or turn off “Embedded widget” in the launcher.</div>
    </div>
  );
}

/** One capital letter for the day of the week: M T W T F S S. */
export function weekdayLetter(iso: string): string {
  return "SMTWTFS"[parseDate(iso).getDay()];
}

export function Habits() {
  const feed = useHabitFeed();
  const live = feed.state === "live";
  const habits = feed.habits;
  const editor = useHabitEditor();
  const [apps] = useCollection("apps");
  const app = apps.find((a) => a.id === "habits");
  const days = lastNDays(28);
  const today = isoDate();
  return (
    <div className="page">
      <PageHead title="Habits" icon="CheckCircle2" sub="Priority 1 on your dashboard. Recurring habits are kept separate from GTD tasks."
        actions={<>{app?.url && <a className="btn" href={app.url} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />Open Habit Tracker</a>}<Link className="btn" to="/launcher?configure=habits"><Icon name="Settings" size={14} />Configure integration</Link></>} />
      {/* The tracker itself is not embedded here; "Open Habit Tracker" (top right) opens it. */}
          {!live && feed.state !== "loading" && <div style={{ marginBottom: 12 }}><MockBanner>{feed.state === "unavailable" ? `${feed.error}. Showing synthetic habits you can tick until it’s reachable.` : "Mock adapter — your existing Habit Tracker isn’t connected yet. Set its URL in the Launcher and run the CQ OS backend; until then these are synthetic habits you can tick."}</MockBanner></div>}
          {/* One grid only: the old "This week" panel repeated the same habits. */}
          <div style={{ marginBottom: 12 }}>
            <Panel title="Last 4 weeks" icon="Activity" actions={<SourceBadge source={live ? "live" : "mock"} />}
              footer={live ? <>Live from your Habit Tracker · profile <Link to="/settings?tab=integrations">{feed.profile}</Link> · numbers are daily totals · – = marked missed · click a square to log, mark missed or clear</> : undefined}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ borderCollapse: "separate", borderSpacing: 3 }}>
                  <thead>
                    <tr><th />{days.map((d) => <th key={d} className="tiny muted habit-wd" style={{ fontWeight: d === today ? 700 : 500, width: 22 }} title={parseDate(d).toLocaleDateString(undefined, { weekday: "long" })}>{weekdayLetter(d)}</th>)}</tr>
                    <tr><th />{days.map((d) => <th key={d} className="tiny muted" style={{ fontWeight: d === today ? 700 : 500, width: 22 }}>{parseDate(d).getDate()}</th>)}</tr>
                  </thead>
                  <tbody>
                    {habits.map((h) => (
                      <tr key={h.id}>
                        <td className="small" style={{ paddingRight: 10, whiteSpace: "nowrap" }}><span className="row">{live && h.color ? <i className="habit-dot" style={{ background: h.color }} /> : <Icon name={h.icon} size={14} className="muted" />}{h.name}</span></td>
                        {days.map((d) => (
                          <td key={d}>{live ? <LiveCell h={h} d={d} today={today} size={20} onEdit={editor.open} /> : <button className={`habit-cell ${h.log[d] ? "on" : ""} ${d === today ? "today" : ""}`} style={{ width: 20, height: 20 }} onClick={() => toggleHabit(h.id, d)} aria-label={`${h.name} ${d}`} aria-pressed={!!h.log[d]}><Icon name="Check" size={10} strokeWidth={3} /></button>}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
            {editor.node}
          </div>
      <div className="grid cols-3" style={{ marginTop: 12 }}>
        <Panel title="Integration plan" icon="Link2">
          <ol className="small dim" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
            <li><b>Level 1 — link:</b> set the Habit Tracker URL in the launcher.</li>
            <li><b>Level 2 — embed:</b> tick “Embedded widget” if the app allows framing.</li>
            <li><b>Level 3 — API widget:</b> {live ? <>✅ connected through the CQ OS backend — read and log.</> : <>read-only REST adapter; needs the backend running and the URL set.</>}</li>
            <li><b>Level 5 — voice:</b> {live ? "✅ " : ""}“log pushups 10”, “mark multivitamins done”, “mark sprints missed yesterday”.</li>
          </ol>
        </Panel>
        <Panel title="Source of truth" icon="Database"><p className="small dim">Your Habit Tracker remains the source of truth. CQ OS reads and logs through the tracker’s own API via the backend adapter and keeps nothing itself — it does not copy habits into its own database.</p></Panel>
        <Panel title="Separation from tasks" icon="Layers"><p className="small dim">GTD keeps recurring habits out of the next-actions list so daily repetition doesn’t bury one-off work.</p></Panel>
      </div>
    </div>
  );
}

export function Finances() {
  const [apps] = useCollection("apps");
  const os = useOS();
  const app = apps.find((a) => a.id === "finance");
  return (
    <div className="page">
      <PageHead title="Finances" icon="Wallet" sub="Your existing financial dashboard stays independent — CQ OS links to it and may show a summary later."
        actions={<Link className="btn" to="/launcher?configure=finance"><Icon name="Settings" size={14} />Configure link</Link>} />
      {app?.url && app.embed ? <EmbeddedApp url={app.url} title="Financial Dashboard" height={720} /> : (
        <div className="grid cols-3">
          <Panel title="Financial dashboard" icon="ExternalLink">
            <div className="col">
              <p className="small dim">{app?.url ? <>Configured: <code>{app.url}</code></> : "No URL set yet. Add your dashboard’s address in the launcher."}</p>
              <button className="btn btn-primary" onClick={() => app && os.openApp(app)}><Icon name="ExternalLink" size={14} />Open financial dashboard</button>
              <p className="tiny muted">Voice: “open my financial dashboard”</p>
            </div>
          </Panel>
          <Panel title="Summary widget (optional, mock)" icon="BarChart3">
            <MockBanner>Preview only — numbers are fictional.</MockBanner>
            <div className="grid cols-3" style={{ marginTop: 10 }}>
              <div className="kpi"><b>72%</b><span>Monthly budget used</span></div>
              <div className="kpi"><b>3</b><span>Bills due this week</span></div>
              <div className="kpi"><b>On track</b><span>Savings goal</span></div>
            </div>
          </Panel>
          <Panel title="Related" icon="Link2">
            <ul className="small dim" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Project: <Link to="/projects/p7">Annual Budget &amp; Tax Review</Link></li>
              <li>Files: <Link to="/files?area=financial">Financial documents</Link></li>
              <li>Privacy: financial data never leaves your dashboard unless you enable an adapter.</li>
            </ul>
          </Panel>
        </div>
      )}
    </div>
  );
}
