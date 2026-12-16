import { useEffect, useState } from "react";
import { ProfilesSettings } from "../../components/ProfileSwitcher";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { PageHead, Panel, Seg, Tabs } from "../../components/ui";
import { apiBase, connectBackend, useBackend } from "../../core/backend";
import { markReading, monthKey, readingConfigured, readingDue, readingHref } from "../../core/monthlyReading";
import { useOS } from "../../core/os";
import { store, useSettings, type Collections } from "../../core/store";
import { ADAPTERS } from "../../core/adapters";

type Tab = "general" | "voice" | "integrations" | "data" | "about";

export default function SettingsPage() {
  const [s, set] = useSettings();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "general";
  const backend = useBackend();
  const os = useOS();
  const [confirmReset, setConfirmReset] = useState(false);

  const exportAll = () => {
    const blob = new Blob([JSON.stringify(store.export(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cq-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const importAll = (f: File) => f.text().then((t) => {
    const d = JSON.parse(t) as Partial<Collections>;
    (Object.keys(d) as (keyof Collections)[]).forEach((k) => store.set(k, d[k] as never));
    os.toast("Backup restored");
  }).catch(() => os.toast("Could not read that backup"));

  return (
    <div className="page">
      <PageHead title="Settings" icon="Settings" sub="Everything is stored on this device (and in the CQ OS backend when it is running)." />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} items={[{ id: "general", label: "General" }, { id: "voice", label: "Voice" }, { id: "integrations", label: "Integrations" }, { id: "data", label: "Data & backup" }, { id: "about", label: "About" }]} />

      {tab === "general" && (
        <div className="grid cols-2">
          <Panel title="Appearance" icon="Monitor">
            <div className="col" style={{ gap: 12 }}>
              <label className="field"><span>Display name</span><input className="input" value={s.displayName} onChange={(e) => set({ displayName: e.target.value })} /></label>
              <div className="field"><span>Theme</span><Seg label="Theme" value={s.theme} onChange={(v) => set({ theme: v })} items={[{ id: "system", label: "System" }, { id: "light", label: "Light", icon: "Sun" }, { id: "dark", label: "Dark", icon: "Moon" }]} /></div>
              <div className="field"><span>Density</span><Seg label="Density" value={s.density} onChange={(v) => set({ density: v })} items={[{ id: "compact", label: "Compact (default)" }, { id: "comfortable", label: "Comfortable" }]} /></div>
              <label className="check"><input type="checkbox" checked={s.contextPanel} onChange={(e) => set({ contextPanel: e.target.checked })} />Show contextual side panel</label>
              <div className="field"><span>Sidebar</span><Seg label="Sidebar" value={s.sidebarCollapsed ? "icons" : "both"} onChange={(v) => set({ sidebarCollapsed: v === "icons" })} items={[{ id: "both", label: "Icons and labels", icon: "PanelLeftOpen" }, { id: "icons", label: "Icons only", icon: "PanelLeftClose" }]} /></div>
              <label className="check"><input type="checkbox" checked={!s.honorSameTab} onChange={(e) => set({ honorSameTab: !e.target.checked })} />Always open apps and links in a new tab</label>
            </div>
          </Panel>
          <Panel title="Dashboard" icon="LayoutDashboard">
            <p className="small dim">Priority order is fixed: <b>1 Habits → 2 Work → 3 Important</b>. Widget customization (show/hide/reorder lower rows) is planned for Phase 8; the data model already separates widgets from the layout.</p>
            <p className="small dim" style={{ marginTop: 8 }}>Applications are managed in the <Link to="/launcher?manage=1">App Launcher</Link>.</p>
          </Panel>
          <ProfilesSettings />
          <MonthlyReadingSettings />
          <Panel title="Accessibility" icon="Eye">
            <ul className="small dim" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Full keyboard navigation, skip link, visible focus rings, ARIA labels.</li>
              <li>Voice navigation for every route and registered app.</li>
              <li>Reduced-motion respected. Larger type/high-contrast themes are reserved for later (see ACCESSIBILITY.md).</li>
            </ul>
          </Panel>
        </div>
      )}

      {tab === "voice" && (
        <div className="grid cols-2">
          <Panel title="Speech recognition" icon="Mic">
            <div className="col" style={{ gap: 10 }}>
              {[{ id: "auto", l: "Automatic (local Whisper → browser → typed)" }, { id: "local-whisper", l: "Local Whisper only (recommended, on-device)" }, { id: "browser", l: "Browser speech API (may use vendor servers)" }, { id: "text", l: "Typed commands only" }].map((o) => (
                <label key={o.id} className="check"><input type="radio" name="engine" checked={s.voiceEngine === o.id} onChange={() => set({ voiceEngine: o.id as typeof s.voiceEngine })} />{o.l}</label>
              ))}
              <div className="tiny muted">Currently active: {os.voice.engine.label}</div>
            </div>
          </Panel>
          <Panel title="Spoken feedback" icon="Volume2">
            <label className="check"><input type="checkbox" checked={s.voiceFeedback} onChange={(e) => set({ voiceFeedback: e.target.checked })} />Speak command results (uses your OS’s local voices)</label>
            <p className="tiny muted" style={{ marginTop: 8 }}>Piper neural TTS on your desktop replaces this in Phase 7.</p>
          </Panel>
        </div>
      )}

      {tab === "integrations" && (
        <>
        <div className="grid cols-2" style={{ marginBottom: 12 }}>
          <Panel title="Habit Tracker" icon="CheckCircle2">
            <div className="col" style={{ gap: 10 }}>
              <label className="field"><span>Profile shown on the dashboard</span>
                <input className="input" list="habit-profiles" aria-label="Habit Tracker profile" value={s.habitProfile ?? ""} placeholder="CQ" maxLength={32}
                  onChange={(e) => set({ habitProfile: e.target.value.replace(/[^A-Za-z0-9_-]/g, "") })} style={{ maxWidth: 160 }} />
                <datalist id="habit-profiles"><option value="CQ" /><option value="TQ" /><option value="PX" /></datalist>
              </label>
              <p className="tiny muted" style={{ margin: 0 }}>Your Habit Tracker keeps separate habits for each person. CQ OS reads and logs the profile named here (blank = CQ). The tracker’s address is set on its <Link to="/launcher?configure=habits">launcher tile</Link>.</p>
            </div>
          </Panel>
        </div>
        <Panel title="Integration adapters" icon="Link2" flush footer={<>Adapters are replaceable: each has a mock implementation today and a documented live implementation path (INTEGRATIONS.md). Mock data is always labelled in the UI.</>}>
          <ul className="list">
            {ADAPTERS.map((a) => (
              <li key={a.id} className="list-row small" style={{ alignItems: "flex-start" }}>
                <Icon name={a.icon} size={15} className="muted" />
                <div className="grow"><b style={{ fontWeight: 600 }}>{a.name}</b><div className="tiny muted">{a.live}</div></div>
                <span className={`badge ${a.mode === "live" ? "green" : a.mode === "link" ? "blue" : "amber"}`}>{a.mode === "mock" ? "Mock" : a.mode === "link" ? "Link only" : "Live"}</span>
                <span className="badge outline">Phase {a.phase}</span>
              </li>
            ))}
          </ul>
        </Panel>
        </>
      )}

      {tab === "data" && (
        <div className="grid cols-2">
          <Panel title="Backend connection" icon="Server">
            <div className="col" style={{ gap: 10 }}>
              <div className="row small"><i className="dot" style={{ background: backend.ok ? "var(--green)" : "var(--slate)" }} />{backend.ok ? `Connected · v${backend.version} · Whisper ${backend.whisper ? "ready" : "not installed"}` : __CQ_DEMO__ ? "Static demo — no backend (by design)" : "Not connected — using browser storage only"}</div>
              <label className="field"><span>Backend URL (blank = same origin / dev proxy)</span><input className="input" value={s.backendUrl} onChange={(e) => set({ backendUrl: e.target.value })} placeholder="http://192.168.1.20:8000" /></label>
              <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => void connectBackend().then((r) => os.toast(r.ok ? "Backend connected" : "Backend not reachable"))}><Icon name="RefreshCw" size={13} />Reconnect</button>
            </div>
          </Panel>
          <Panel title="Backup & reset" icon="Archive">
            <div className="col" style={{ gap: 10 }}>
              <div className="row wrap">
                <button className="btn" onClick={exportAll}><Icon name="Download" size={14} />Export everything (JSON)</button>
                <label className="btn"><Icon name="Upload" size={14} />Restore backup<input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importAll(e.target.files[0])} /></label>
              </div>
              {confirmReset ? (
                <div className="row"><span className="small" style={{ color: "var(--red)" }}>Replace all data with the demo data?</span><button className="btn btn-sm" onClick={() => setConfirmReset(false)}>Cancel</button><button className="btn btn-sm btn-danger" onClick={() => { store.reset(); setConfirmReset(false); os.toast("Demo data restored"); }}>Reset</button></div>
              ) : <button className="btn btn-ghost btn-danger" style={{ alignSelf: "flex-start" }} onClick={() => setConfirmReset(true)}><Icon name="RotateCcw" size={14} />Reset to demo data</button>}
            </div>
          </Panel>
        </div>
      )}

      {tab === "about" && (
        <Panel title="About CQ OS" icon="Info">
          <dl className="small" style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: "6px 12px", margin: 0 }}>
            <dt className="muted">Version</dt><dd style={{ margin: 0 }}>{__CQ_VERSION__}</dd>
            <dt className="muted">Commit</dt><dd style={{ margin: 0 }}><code>{__CQ_COMMIT__}</code></dd>
            <dt className="muted">Built</dt><dd style={{ margin: 0 }}>{__CQ_BUILD_DATE__}</dd>
            <dt className="muted">Mode</dt><dd style={{ margin: 0 }}>{__CQ_DEMO__ ? "Public demo (synthetic data)" : "Local application"}</dd>
            <dt className="muted">Repository</dt><dd style={{ margin: 0 }}><a href="https://github.com/cjqu001/cqOS" target="_blank" rel="noreferrer">github.com/cjqu001/cqOS</a></dd>
            <dt className="muted">Live demo</dt><dd style={{ margin: 0 }}><a href="https://cjqu001.github.io/cqOS/" target="_blank" rel="noreferrer">cjqu001.github.io/cqOS</a></dd>
            <dt className="muted">License</dt><dd style={{ margin: 0 }}>MIT · all runtime dependencies open source</dd>
          </dl>
        </Panel>
      )}
    </div>
  );
}

/** The reading that comes back on the dashboard every month (e.g. Monthly Motivation). */
function MonthlyReadingSettings() {
  const [s, set] = useSettings();
  const backend = useBackend();
  const [files, setFiles] = useState<string[]>([]);
  const r = s.monthlyReading ?? { title: "", source: "" };
  useEffect(() => {
    if (!backend.ok) return;
    fetch(`${apiBase()}/api/reading`).then((res) => res.json()).then((b: { files?: string[] }) => setFiles(b.files ?? [])).catch(() => setFiles([]));
  }, [backend.ok]);
  const update = (patch: Partial<typeof r>) => set({ monthlyReading: { ...r, ...patch } });
  return (
    <Panel title="Monthly reading" icon="BookOpen">
      <div className="col" style={{ gap: 10 }}>
        <label className="field"><span>Title</span><input className="input" aria-label="Monthly reading title" value={r.title} placeholder="Monthly Motivation" onChange={(e) => update({ title: e.target.value })} /></label>
        <label className="field"><span>File or link</span>
          <input className="input" aria-label="Monthly reading file or link" list="reading-files" value={r.source} placeholder="Monthly_Motivation.pdf or https://…" onChange={(e) => update({ source: e.target.value })} />
          <datalist id="reading-files">{files.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
        <p className="tiny muted" style={{ margin: 0 }}>
          From the 1st of each month it shows at the top of Today until you open it, then stays one click away in the dashboard header (or say “open monthly motivation”).
          Files go in <code>backend/data/reading</code> on this PC — private, never in git.{!backend.ok && " Files need the CQ OS backend running; links work anywhere."}
        </p>
        {readingConfigured(r) && (
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <a className="btn btn-sm" href={readingHref(r)} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={13} />Open</a>
            {readingDue(r)
              ? <button className="btn btn-sm" onClick={() => markReading(monthKey())}>Mark read this month</button>
              : <button className="btn btn-sm" onClick={() => markReading(undefined)}>Show on dashboard again</button>}
            <span className="tiny muted" style={{ alignSelf: "center" }}>{readingDue(r) ? "Showing on the dashboard now" : `Read this month`}</span>
          </div>
        )}
      </div>
    </Panel>
  );
}
