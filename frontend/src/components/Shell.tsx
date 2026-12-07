import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "./Icon";
import { Kbd } from "./ui";
import { ROUTES, EDIT_SIDEBAR_EVENT, type RouteDef } from "../core/commands";
import { ALWAYS_SHOWN, RESET_NAV, movePinned, navLayout, placePinned, toggleHidden, togglePin, type NavPrefs } from "../core/navLayout";
import { useOS } from "../core/os";
import { useCollection, useSettings } from "../core/store";
import { useBackend } from "../core/backend";
import { timeLabel } from "../core/dates";
import { searchAll } from "../core/search";
import { IdeasPanel } from "./IdeasPanel";

export function Shell({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useSettings();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setMobileOpen(false), [location.pathname]);

  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === "dark" || (settings.theme === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document.documentElement.dataset.density = settings.density;
    };
    apply();
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    mq?.addEventListener?.("change", apply);
    return () => mq?.removeEventListener?.("change", apply);
  }, [settings.theme, settings.density]);

  return (
    <div className={`shell ${settings.sidebarCollapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}>
      <a href="#main" className="sr-only">Skip to content</a>
      <Sidebar collapsed={settings.sidebarCollapsed} onToggle={() => setSettings({ sidebarCollapsed: !settings.sidebarCollapsed })} />
      <div className="main-col">
        <Topbar onMenu={() => setMobileOpen((v) => !v)} />
        <div className="main-row">
          <main id="main" className="content" tabIndex={-1}>{children}</main>
          {settings.contextPanel && !(settings.projectsMinimal && location.pathname.startsWith("/projects")) && <ContextPanel />}
        </div>
      </div>
      {mobileOpen && <div className="overlay" style={{ zIndex: 35, padding: 0 }} onClick={() => setMobileOpen(false)} />}
      <MobileTabbar />
      <CommandPalette />
      <QuickCapture />
      <IdeasPanel />
      <VoiceHud />
      <Toasts />
    </div>
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const [tasks] = useCollection("tasks");
  const [emails] = useCollection("emails");
  const [settings, setSettings] = useSettings();
  const [editing, setEditing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [dragPath, setDragPath] = useState<string | null>(null);
  const counts: Record<string, number> = {
    "/inbox": tasks.filter((t) => t.status === "inbox").length,
    "/tasks": tasks.filter((t) => t.status === "next").length,
    "/email": emails.filter((e) => e.unread).length,
  };
  const layout = navLayout(ROUTES, settings);
  const moreOpen = editing || !!settings.sidebarMoreOpen;
  const save = (p: NavPrefs) => setSettings(p);

  // "edit sidebar" from the palette or voice.
  useEffect(() => {
    const on = () => { if (collapsed) onToggle(); setEditing(true); };
    window.addEventListener(EDIT_SIDEBAR_EVENT, on);
    return () => window.removeEventListener(EDIT_SIDEBAR_EVENT, on);
  }, [collapsed, onToggle]);

  const link = (r: RouteDef) => (
    <NavLink key={r.path} to={r.path} end={r.path === "/"} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`} title={collapsed ? r.title : undefined}>
      <Icon name={r.icon} size={16} />
      <span className="nav-label">{r.title}</span>
      {counts[r.path] ? <span className="count">{counts[r.path]}</span> : null}
    </NavLink>
  );

  const editRow = (r: RouteDef, kind: "pinned" | "more" | "hidden", i = 0, n = 0) => (
    <div
      key={r.path}
      className={`nav-link nav-edit ${dragPath === r.path ? "dragging" : ""}`}
      draggable={kind === "pinned"}
      onDragStart={(e) => { setDragPath(r.path); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.title); }}
      onDragOver={(e) => { if (dragPath && kind === "pinned") e.preventDefault(); }}
      onDrop={(e) => { e.preventDefault(); if (dragPath && dragPath !== r.path) save(placePinned(settings, dragPath, r.path)); setDragPath(null); }}
      onDragEnd={() => setDragPath(null)}
    >
      {kind === "pinned" ? <Icon name="GripVertical" size={14} className="grip" /> : null}
      <Icon name={r.icon} size={16} />
      <span className="nav-label">{r.title}</span>
      <span className="nav-edit-actions">
        {kind === "pinned" && <>
          <button className="icon-btn sm" disabled={i === 0} onClick={() => save(movePinned(settings, r.path, -1))} aria-label={`Move ${r.title} up`} title="Move up"><Icon name="ArrowUp" size={12} /></button>
          <button className="icon-btn sm" disabled={i === n - 1} onClick={() => save(movePinned(settings, r.path, 1))} aria-label={`Move ${r.title} down`} title="Move down"><Icon name="ArrowDown" size={12} /></button>
        </>}
        {kind !== "hidden" && (
          <button className="icon-btn sm" onClick={() => save(togglePin(settings, r.path))} aria-label={kind === "pinned" ? `Unpin ${r.title}` : `Pin ${r.title}`} title={kind === "pinned" ? "Unpin (move to More)" : "Pin to top"}>
            <Icon name={kind === "pinned" ? "PinOff" : "Pin"} size={12} />
          </button>
        )}
        {!ALWAYS_SHOWN.has(r.path) && (
          <button className="icon-btn sm" onClick={() => save(toggleHidden(settings, r.path))} aria-label={kind === "hidden" ? `Show ${r.title}` : `Hide ${r.title}`} title={kind === "hidden" ? "Show in sidebar" : "Hide (still in search and voice)"}>
            <Icon name={kind === "hidden" ? "Eye" : "EyeOff"} size={12} />
          </button>
        )}
      </span>
    </div>
  );

  return (
    <aside className={`sidebar ${editing ? "editing" : ""}`} aria-label="Primary">
      <div className="brand">
        <div className="brand-mark" aria-hidden>CQ</div>
        <div className="brand-text">
          <div className="brand-name">CQ OS</div>
          <div className="brand-sub">Personal operating system</div>
        </div>
      </div>
      <nav className="nav">
        <div className="nav-section">
          {editing && <div className="nav-section-title">Pinned</div>}
          {editing ? layout.pinned.map((r, i) => editRow(r, "pinned", i, layout.pinned.length)) : layout.pinned.map(link)}
          {editing && dragPath && (
            <div className="nav-drop-end" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); save(placePinned(settings, dragPath, null)); setDragPath(null); }}>Drop here for last</div>
          )}
        </div>
        {(layout.more.length > 0 || editing) && (
          <div className="nav-section">
            <button className="nav-more" aria-expanded={moreOpen} disabled={editing} onClick={() => setSettings({ sidebarMoreOpen: !settings.sidebarMoreOpen })} title={collapsed ? "More pages" : undefined}>
              {collapsed ? <Icon name="MoreHorizontal" size={16} /> : <><Icon name={moreOpen ? "ChevronDown" : "ChevronRight"} size={12} />More <span className="count">{layout.more.length}</span></>}
            </button>
            {moreOpen && (editing ? layout.more.map((r) => editRow(r, "more")) : layout.more.map(link))}
          </div>
        )}
        {editing && layout.hidden.length > 0 && (
          <div className="nav-section">
            <div className="nav-section-title">Hidden</div>
            {layout.hidden.map((r) => editRow(r, "hidden"))}
          </div>
        )}
      </nav>
      {editing && (
        <div className="sidebar-edit-bar">
          {confirmReset ? <>
            <span className="tiny">Restore defaults?</span>
            <button className="btn btn-sm" onClick={() => { save(RESET_NAV); setConfirmReset(false); }}>Restore</button>
            <button className="btn btn-sm btn-ghost" onClick={() => setConfirmReset(false)}>Cancel</button>
          </> : <>
            <button className="btn btn-sm btn-ghost" onClick={() => setConfirmReset(true)} title="Today, Projects, Inbox, Knowledge, Apps"><Icon name="RotateCcw" size={13} />Restore defaults</button>
            <button className="btn btn-sm btn-primary" onClick={() => { setEditing(false); setConfirmReset(false); }}>Done</button>
          </>}
        </div>
      )}
      <div className="sidebar-foot">
        <button className="icon-btn" onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          <Icon name={collapsed ? "PanelLeftOpen" : "PanelLeftClose"} size={16} />
        </button>
        {!collapsed && !editing && (
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Edit sidebar" title="Edit sidebar: pin, hide, reorder"><Icon name="Pencil" size={14} /></button>
        )}
        <span className="sidebar-foot-text tiny muted">v{__CQ_VERSION__} · {__CQ_COMMIT__}</span>
      </div>
    </aside>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const os = useOS();
  const [apps] = useCollection("apps");
  const [settings, setSettings] = useSettings();
  const backend = useBackend();
  const pinned = useMemo(() => apps.filter((a) => a.pinned).sort((a, b) => a.order - b.order), [apps]);
  const dark = document.documentElement.dataset.theme === "dark";
  const v = os.voice;
  return (
    <header className="topbar">
      <button className="icon-btn mobile-only" onClick={onMenu} aria-label="Open navigation"><Icon name="List" size={18} /></button>
      <button className="search-trigger" onClick={() => os.openPalette()} aria-label="Search and commands (Ctrl+K)">
        <Icon name="Search" size={15} />
        <span>Search, open apps, run commands…</span>
        <Kbd k="Ctrl K" />
      </button>
      <div className="dock-sep" />
      <nav className="dock" aria-label="Pinned applications">
        {pinned.map((a) => (
          <button key={a.id} className="dock-item" onClick={() => os.openApp(a)} title={`${a.name}${a.url ? "" : a.route ? "" : " (not configured)"}`} aria-label={`Open ${a.name}`}>
            <Icon name={a.icon} size={17} />
          </button>
        ))}
        <Link to="/launcher" className="dock-item" title="All applications" aria-label="All applications"><Icon name="LayoutGrid" size={17} /></Link>
      </nav>
      <div className="spacer" />
      <button className={`btn btn-sm ${os.ideasOpen ? "on" : ""}`} onClick={() => os.setIdeasOpen((v) => !v)} aria-pressed={os.ideasOpen} title="Ideas (Alt+I)"><Icon name="Lightbulb" size={14} /><span className="nav-label">Ideas</span></button>
      <button className="btn btn-sm hide-mobile" onClick={() => os.setCaptureOpen(true)} title="Quick capture (Alt+N)"><Icon name="Plus" size={14} /><span className="nav-label">Capture</span></button>
      <button
        className={`mic-btn ${v.state}`}
        onClick={os.toggleVoice}
        aria-pressed={v.state === "listening"}
        aria-label={v.state === "listening" ? "Stop listening" : "Start voice command (Alt+M)"}
        title={`Voice: ${v.engine.label} (Alt+M)`}
      >
        {v.state === "listening" ? <span className="pulse" /> : <Icon name={v.state === "processing" ? "AudioLines" : "Mic"} size={15} />}
        <span className="mic-label">{v.state === "listening" ? "Listening…" : v.state === "processing" ? "Transcribing…" : "Voice"}</span>
      </button>
      <span className="badge outline" title={backend.ok ? `Backend connected${backend.whisper ? " · local Whisper ready" : ""}` : __CQ_DEMO__ ? "Static demo — synthetic data, no backend" : "Backend offline — using local browser storage"}>
        <i className="dot" style={{ background: backend.ok ? "var(--green)" : __CQ_DEMO__ ? "var(--amber)" : "var(--slate)" }} />
        <span className="nav-label">{backend.ok ? "Local" : __CQ_DEMO__ ? "Demo" : "Offline"}</span>
      </span>
      <button className="icon-btn hide-mobile" onClick={() => setSettings({ theme: dark ? "light" : "dark" })} aria-label="Toggle theme" title="Toggle light/dark"><Icon name={dark ? "Sun" : "Moon"} size={16} /></button>
      <button className={`icon-btn hide-mobile ${settings.contextPanel ? "on" : ""}`} onClick={() => setSettings({ contextPanel: !settings.contextPanel })} aria-label="Toggle side panel" title="Toggle side panel"><Icon name={settings.contextPanel ? "PanelRightClose" : "PanelRightOpen"} size={16} /></button>
    </header>
  );
}

function ContextPanel() {
  const [events] = useCollection("events");
  const [log] = useCollection("voiceLog");
  const os = useOS();
  const today = new Date().toDateString();
  const todays = events.filter((e) => new Date(e.start).toDateString() === today).sort((a, b) => a.start.localeCompare(b.start));
  const now = Date.now();
  return (
    <aside className="context-panel" aria-label="Context panel">
      <h3 className="row" style={{ marginBottom: 8 }}><Icon name="CalendarDays" size={14} className="muted" />Today’s agenda</h3>
      <ul className="list" style={{ marginBottom: 16 }}>
        {todays.map((e) => {
          const past = new Date(e.end).getTime() < now;
          const live = new Date(e.start).getTime() <= now && !past;
          return (
            <li key={e.id} className="row" style={{ padding: "5px 0", opacity: past ? 0.5 : 1, alignItems: "flex-start" }}>
              <span className="num small muted" style={{ width: 58, flexShrink: 0 }}>{timeLabel(e.start)}</span>
              <span className="grow">
                <span className="small" style={{ fontWeight: 560 }}>{e.title}</span>
                <span className="tiny muted" style={{ display: "block" }}>{e.calendar}</span>
              </span>
              {live && <span className="badge red">Now</span>}
            </li>
          );
        })}
      </ul>
      <h3 className="row" style={{ marginBottom: 8 }}><Icon name="Mic" size={14} className="muted" />Voice & command log</h3>
      {log.length === 0 ? (
        <p className="small muted">Try the mic or press <Kbd k="Ctrl K" /> and type “open jellyfin”, “show my tasks” or “add task call the lab”.</p>
      ) : (
        <ul className="list">
          {log.slice(0, 8).map((l) => (
            <li key={l.id} style={{ padding: "5px 0", borderTop: "1px solid var(--border)" }}>
              <div className="small">“{l.heard}”</div>
              <div className="tiny" style={{ color: l.ok ? "var(--green)" : "var(--red)" }}>{l.result}</div>
            </li>
          ))}
        </ul>
      )}
      <div className="divider" />
      <h3 style={{ marginBottom: 6 }}>Shortcuts</h3>
      <dl className="tiny" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 10px", margin: 0 }}>
        <dt><Kbd k="Ctrl K" /></dt><dd style={{ margin: 0 }}>Search & commands</dd>
        <dt><Kbd k="Alt M" /></dt><dd style={{ margin: 0 }}>Voice command</dd>
        <dt><Kbd k="Alt N" /></dt><dd style={{ margin: 0 }}>Quick capture</dd>
        <dt><Kbd k="g t" /></dt><dd style={{ margin: 0 }}>Go to tasks (g + h/l/i/p/c/e/k/r/f/s)</dd>
      </dl>
      <button className="btn btn-sm" style={{ marginTop: 12 }} onClick={() => os.openPalette("")}>All commands</button>
    </aside>
  );
}

function MobileTabbar() {
  const os = useOS();
  const items = [
    { to: "/", icon: "LayoutDashboard", label: "Today" },
    { to: "/tasks", icon: "ListChecks", label: "Tasks" },
    null,
    { to: "/launcher", icon: "LayoutGrid", label: "Apps" },
    { to: "/inbox", icon: "Inbox", label: "Inbox" },
  ];
  return (
    <nav className="mobile-tabbar" aria-label="Mobile navigation">
      {items.map((it, i) => it ? (
        <NavLink key={it.to} to={it.to} end={it.to === "/"} className={({ isActive }) => (isActive ? "active" : "")}><Icon name={it.icon} size={20} />{it.label}</NavLink>
      ) : (
        <button key={i} onClick={os.toggleVoice} aria-label="Voice command">
          <span className={`mic-fab ${os.voice.state === "listening" ? "listening" : ""}`}><Icon name="Mic" size={22} /></span>
        </button>
      ))}
    </nav>
  );
}

function CommandPalette() {
  const os = useOS();
  const navigate = useNavigate();
  const [q, setQ] = useState(os.palette.query);
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (os.palette.open) { setQ(os.palette.query); setSel(0); setTimeout(() => inputRef.current?.focus(), 0); } }, [os.palette.open, os.palette.query]);
  const [tasks] = useCollection("tasks");
  const [projects] = useCollection("projects");
  const [notes] = useCollection("notes");
  const [refs] = useCollection("references");
  const [files] = useCollection("files");
  const [emails] = useCollection("emails");

  const items = useMemo(() => {
    type Item = { key: string; group: string; title: string; sub?: string; icon: string; hint?: string; run: () => void };
    const out: Item[] = [];
    const ql = q.trim().toLowerCase();
    const cmds = os.commands.filter((c) => !ql || c.title.toLowerCase().includes(ql) || c.phrases.some((p) => p.includes(ql)));
    cmds.slice(0, ql ? 8 : 40).forEach((c) => out.push({ key: c.id, group: c.group, title: c.title, icon: c.icon ?? "Zap", hint: c.shortcut, run: () => { const r = os.runCommand(c); os.toast(r); } }));
    if (ql) {
      searchAll(ql, { tasks, projects, notes, refs, files, emails }).slice(0, 14).forEach((r) =>
        out.push({ key: r.key, group: r.group, title: r.title, sub: r.sub, icon: r.icon, run: () => navigate(r.to) }));
      out.push({ key: "run-text", group: "Run as command", title: `Run “${q}”`, icon: "Terminal", hint: "Enter", run: () => { const r = os.run(q, "text"); if (r.ok) os.toast(r.result); } });
      out.push({ key: "capture-text", group: "Run as command", title: `Capture “${q}” to inbox`, icon: "Inbox", run: () => { os.capture(q); os.toast("Captured to GTD inbox"); } });
    }
    return out;
  }, [q, os, tasks, projects, notes, refs, files, emails, navigate]);

  if (!os.palette.open) return null;
  const choose = (i: number) => { const it = items[i]; os.closePalette(); it?.run(); };
  let lastGroup = "";
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) os.closePalette(); }}>
      <div className="dialog" role="dialog" aria-label="Command palette" aria-modal="true">
        <div className="dialog-head">
          <Icon name="Search" size={17} className="muted" />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder="Type a command (“open jellyfin”, “add task …”) or search"
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === "Escape") os.closePalette();
              if (e.key === "Enter") {
                e.preventDefault();
                // Free text that matches a command runs directly (same path as voice).
                if (q.trim() && sel === 0) {
                  const r = os.run(q, "text");
                  if (r.ok) { os.closePalette(); os.toast(r.result); return; }
                }
                choose(sel);
              }
            }}
            aria-label="Command or search"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" id="palette-list" role="listbox">
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? <div className="palette-group">{it.group}</div> : null;
            lastGroup = it.group;
            return (
              <div key={it.key}>
                {header}
                <div className="palette-item" role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => choose(i)}>
                  <Icon name={it.icon} size={15} />
                  <span className="grow truncate">{it.title}{it.sub && <span className="muted small"> · {it.sub}</span>}</span>
                  {it.hint && <span className="hint">{it.hint.split(" ").map((k, j) => <kbd key={j}>{k}</kbd>)}</span>}
                </div>
              </div>
            );
          })}
          {items.length === 0 && <div className="empty">No matches</div>}
        </div>
      </div>
    </div>
  );
}

function QuickCapture() {
  const os = useOS();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"thought" | "task" | "idea" | "link" | "note">("thought");
  if (!os.captureOpen) return null;
  const submit = () => {
    if (!text.trim()) return;
    os.capture(text.trim(), /^https?:\/\//.test(text.trim()) ? "link" : kind);
    os.toast("Captured to GTD inbox");
    setText("");
    os.setCaptureOpen(false);
  };
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) os.setCaptureOpen(false); }}>
      <div className="dialog" role="dialog" aria-label="Quick capture" aria-modal="true">
        <div className="dialog-head"><Icon name="Inbox" size={16} /><h2>Quick capture</h2><span className="muted small" style={{ marginLeft: "auto" }}>Goes to your GTD inbox — clarify later</span></div>
        <div className="dialog-body col">
          <textarea autoFocus className="textarea" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="What’s on your mind? A task, idea, link…"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } if (e.key === "Escape") os.setCaptureOpen(false); }} />
          <div className="seg" role="group" aria-label="Item type">
            {(["thought", "task", "idea", "link", "note"] as const).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}
          </div>
        </div>
        <div className="dialog-foot">
          <button className="btn btn-ghost" onClick={() => os.setCaptureOpen(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={submit}>Capture <kbd style={{ background: "transparent", color: "inherit", borderColor: "currentColor" }}>Enter</kbd></button>
        </div>
      </div>
    </div>
  );
}

function VoiceHud() {
  const os = useOS();
  const v = os.voice;
  const t = v.trace;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (v.state !== "idle") { setVisible(true); return; }
    if (t?.result) { setVisible(true); const id = setTimeout(() => setVisible(false), 4500); return () => clearTimeout(id); }
  }, [v.state, t?.result]);
  if (!visible || !t) return null;
  return (
    <div className="voice-hud" role="status" aria-live="polite">
      <div className="row" style={{ marginBottom: 6 }}>
        <span className={`badge ${v.state === "listening" ? "red" : v.state === "processing" ? "amber" : t.ok ? "green" : t.result ? "red" : ""}`}>
          {v.state === "listening" ? "Listening" : v.state === "processing" ? "Transcribing locally" : t.ok ? "Done" : "Not understood"}
        </span>
        <span className="tiny muted">{t.engine}</span>
        <button className="icon-btn sm" style={{ marginLeft: "auto" }} onClick={() => setVisible(false)} aria-label="Close"><Icon name="X" size={14} /></button>
      </div>
      <dl className="stage">
        <dt>Microphone</dt><dd>{v.state === "listening" ? "On — speak now (Esc to cancel)" : "Off"}</dd>
        <dt>Heard</dt><dd>{t.heard || t.interim ? `“${t.heard || t.interim}”` : <span className="muted">…</span>}</dd>
        <dt>Command</dt><dd>{t.command ?? <span className="muted">—</span>}</dd>
        <dt>Result</dt><dd style={{ color: t.ok === false ? "var(--red)" : undefined }}>{t.result ?? <span className="muted">—</span>}</dd>
      </dl>
    </div>
  );
}

function Toasts() {
  const os = useOS();
  return (
    <div className="toasts" aria-live="polite">
      {os.toasts.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.text}</span>
          {t.action && <button onClick={() => { t.action!.run(); os.dismissToast(t.id); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
