import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { LifecycleLegend, PageHead, Seg } from "../../components/ui";
import { checkAppHealth, useBackend } from "../../core/backend";
import { uid } from "../../core/dates";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";
import { INTEGRATION_LABELS, LIFECYCLE_LABELS, type AppEntry } from "../../core/types";
import { AppEditor } from "./AppEditor";

type View = "category" | "all" | "favorites";

export function moveApp(apps: AppEntry[], id: string, targetId: string): AppEntry[] {
  const sorted = [...apps].sort((a, b) => a.order - b.order);
  const from = sorted.findIndex((a) => a.id === id);
  const to = sorted.findIndex((a) => a.id === targetId);
  if (from < 0 || to < 0 || from === to) return apps;
  const [item] = sorted.splice(from, 1);
  sorted.splice(to, 0, item);
  return sorted.map((a, i) => ({ ...a, order: i }));
}

export default function Launcher() {
  const [apps, setApps] = useCollection("apps");
  const [categories, setCategories] = useCollection("categories");
  const [params, setParams] = useSearchParams();
  const os = useOS();
  const backend = useBackend();
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>("category");
  const [cat, setCat] = useState<string>("all");
  const [editing, setEditing] = useState<AppEntry | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [health, setHealth] = useState<Record<string, "up" | "down" | "unknown">>({});
  const [editMode, setEditMode] = useState(false);

  // ?configure=<id> opens the editor (used by voice/dashboard when a URL is missing).
  useEffect(() => {
    const id = params.get("configure");
    if (id) {
      const a = apps.find((x) => x.id === id);
      if (a) setEditing(a);
    }
  }, [params, apps]);

  useEffect(() => {
    if (!backend.ok) return;
    apps.filter((a) => a.healthCheck && a.url.startsWith("http")).forEach((a) => {
      void checkAppHealth(a.url).then((s) => setHealth((h) => ({ ...h, [a.id]: s })));
    });
  }, [backend.ok, apps]);

  const sorted = useMemo(() => [...apps].sort((a, b) => a.order - b.order), [apps]);
  const filtered = sorted.filter((a) => {
    const ql = q.trim().toLowerCase();
    const matchQ = !ql || [a.name, a.description, a.category, ...a.aliases].some((s) => s.toLowerCase().includes(ql));
    const matchC = cat === "all" || a.category === cat;
    const matchV = view !== "favorites" || a.favorite;
    return matchQ && matchC && matchV;
  });
  const catsSorted = [...categories].sort((a, b) => a.order - b.order);
  const unconfigured = apps.filter((a) => !a.url && !a.route).length;

  const patch = (id: string, p: Partial<AppEntry>) => setApps((as) => as.map((a) => (a.id === id ? { ...a, ...p } : a)));
  const nudge = (id: string, dir: -1 | 1) => {
    const i = sorted.findIndex((a) => a.id === id);
    const j = i + dir;
    if (j < 0 || j >= sorted.length) return;
    setApps(moveApp(apps, id, sorted[j].id));
  };

  const closeEditor = () => {
    setEditing(null);
    if (params.get("configure")) { params.delete("configure"); setParams(params, { replace: true }); }
  };

  const save = (a: AppEntry) => {
    setApps((as) => (as.some((x) => x.id === a.id) ? as.map((x) => (x.id === a.id ? a : x)) : [...as, { ...a, order: as.length }]));
    if (!categories.some((c) => c.id === a.category)) setCategories((cs) => [...cs, { id: a.category, name: a.category, order: cs.length }]);
    os.toast(`Saved ${a.name} — voice: “open ${a.name.toLowerCase()}”`);
    closeEditor();
  };

  const remove = (a: AppEntry) => {
    setApps((as) => as.filter((x) => x.id !== a.id));
    os.toast(`Removed ${a.name}`, { label: "Undo", run: () => store.set("apps", (as) => [...as, a]) });
    closeEditor();
  };

  const newApp = (): AppEntry => ({
    id: uid("app"), name: "", description: "", url: "", icon: "Globe", category: cat !== "all" ? cat : catsSorted[0]?.id ?? "productivity",
    favorite: false, pinned: false, order: apps.length, aliases: [], integration: 1, lifecycle: "existing", openIn: "new", embed: false, healthCheck: true,
  });

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ apps, categories }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "cq-os-launcher.json";
    a.click();
  };

  const importJson = (file: File) => {
    file.text().then((t) => {
      const d = JSON.parse(t) as { apps: AppEntry[]; categories?: typeof categories };
      if (!Array.isArray(d.apps)) throw new Error("Invalid file");
      setApps(d.apps);
      if (d.categories) setCategories(d.categories);
      os.toast(`Imported ${d.apps.length} applications`);
    }).catch(() => os.toast("Could not import that file"));
  };

  const renderTile = (a: AppEntry) => {
    const status = health[a.id];
    const configured = !!(a.url || a.route);
    return (
      <div
        key={a.id}
        className={`tile ${dragId === a.id ? "dragging" : ""} ${overId === a.id && dragId !== a.id ? "drop-target" : ""}`}
        draggable
        onDragStart={(e) => { setDragId(a.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", a.id); }}
        onDragOver={(e) => { e.preventDefault(); setOverId(a.id); }}
        onDragLeave={() => setOverId((o) => (o === a.id ? null : o))}
        onDrop={(e) => { e.preventDefault(); if (dragId) setApps(moveApp(apps, dragId, a.id)); setDragId(null); setOverId(null); }}
        onDragEnd={() => { setDragId(null); setOverId(null); }}
        onClick={() => (editMode ? setEditing(a) : os.openApp(a))}
        onKeyDown={(e) => {
          if (e.key === "Enter") os.openApp(a);
          if (e.key === "e") setEditing(a);
          if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); nudge(a.id, -1); }
          if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); nudge(a.id, 1); }
        }}
        role="button"
        tabIndex={0}
        aria-label={`${a.name}. ${a.description}${configured ? "" : " Not configured."} Press E to edit, Alt+Arrow to reorder.`}
      >
        <div className="tile-flags">
          {status && <i className="dot" title={`Service ${status}`} style={{ background: status === "up" ? "var(--green)" : status === "down" ? "var(--red)" : "var(--slate)" }} />}
          <i className={`lc-dot lc-${a.lifecycle}`} title={LIFECYCLE_LABELS[a.lifecycle]} />
          <button className="icon-btn sm" onClick={(e) => { e.stopPropagation(); patch(a.id, { favorite: !a.favorite }); }} aria-label={a.favorite ? `Unfavorite ${a.name}` : `Favorite ${a.name}`} aria-pressed={a.favorite} title="Favorite">
            <Icon name="Star" size={13} className={a.favorite ? "" : "muted"} strokeWidth={a.favorite ? 2.4 : 1.8} />
          </button>
        </div>
        <div className="tile-icon" style={a.favorite ? { color: "var(--accent-text)" } : undefined}><Icon name={a.icon} size={18} /></div>
        <div className="tile-name truncate" style={{ paddingRight: 30 }}>{a.name}</div>
        <div className="tile-desc">{a.description}</div>
        <div className="row tiny muted" style={{ marginTop: "auto", gap: 6 }}>
          {configured ? <span className="truncate">{a.url ? new URL(a.url, location.href).host || a.url.split(":")[0] : "Built-in"}</span> : <span style={{ color: "var(--amber)", fontWeight: 600 }}>Set URL</span>}
          <span style={{ marginLeft: "auto" }} title={`Integration level: ${INTEGRATION_LABELS[a.integration]}`}>L{a.integration}</span>
          {a.pinned && <Icon name="Pin" size={11} />}
          <button className="icon-btn sm" onClick={(e) => { e.stopPropagation(); setEditing(a); }} aria-label={`Edit ${a.name}`} title="Edit"><Icon name="Pencil" size={12} /></button>
        </div>
      </div>
    );
  };

  return (
    <div className="page">
      <PageHead title="Manage apps" icon="LayoutGrid"
        sub={<>{apps.length} applications · {apps.filter((a) => a.favorite).length} favorites · {unconfigured ? <span style={{ color: "var(--amber)" }}>{unconfigured} need a URL</span> : "all configured"} · every app is voice-addressable</>}
        actions={<>
          <label className="btn" title="Import launcher JSON"><Icon name="Upload" size={14} />Import<input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} /></label>
          <button className="btn" onClick={exportJson}><Icon name="Download" size={14} />Export</button>
          <button className={`btn ${editMode ? "btn-primary" : ""}`} onClick={() => setEditMode((v) => !v)} aria-pressed={editMode}><Icon name="Pencil" size={14} />{editMode ? "Done editing" : "Edit mode"}</button>
          <button className="btn btn-primary" onClick={() => setEditing(newApp())}><Icon name="Plus" size={14} />Add application</button>
          <Link className="btn" to="/launcher"><Icon name="Check" size={14} />Done</Link>
        </>} />

      <div className="row wrap" style={{ marginBottom: 12, gap: 8 }}>
        <div className="row" style={{ position: "relative", flex: "0 1 320px" }}>
          <Icon name="Search" size={14} className="muted" />
          <input className="input" placeholder="Search applications…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search applications" />
        </div>
        <select className="select" style={{ width: 200 }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category filter">
          <option value="all">All categories</option>
          {catsSorted.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Seg label="Launcher view" value={view} onChange={setView} items={[{ id: "category", label: "By category", icon: "Layers" }, { id: "all", label: "Custom order", icon: "GripVertical" }, { id: "favorites", label: "Favorites", icon: "Star" }]} />
        <div className="spacer" />
        <LifecycleLegend />
      </div>

      {editMode && <div className="mock-banner" style={{ marginBottom: 12, background: "var(--accent-soft)", color: "var(--accent-text)", borderColor: "var(--accent)" }}><Icon name="Info" size={14} />Edit mode: click a tile to edit. Drag tiles (or focus one and press Alt+←/→) to reorder. Changes save instantly to this device{backend.ok ? " and the CQ OS backend" : ""}.</div>}

      {view === "category" ? (
        catsSorted.filter((c) => cat === "all" || c.id === cat).map((c) => {
          const items = filtered.filter((a) => a.category === c.id);
          if (!items.length) return null;
          return (
            <section key={c.id} style={{ marginBottom: 18 }} aria-labelledby={`cat-${c.id}`}>
              <div className="row" style={{ marginBottom: 8 }}>
                <h2 id={`cat-${c.id}`}>{c.name}</h2>
                <span className="muted small">{items.length}</span>
                {editMode && (
                  <button className="btn btn-ghost btn-sm" onClick={() => {
                    const name = window.prompt("Rename category", c.name);
                    if (name?.trim()) setCategories((cs) => cs.map((x) => (x.id === c.id ? { ...x, name: name.trim() } : x)));
                  }}><Icon name="Pencil" size={12} />Rename</button>
                )}
              </div>
              <div className="tiles">{items.map(renderTile)}</div>
            </section>
          );
        })
      ) : (
        <div className="tiles">{filtered.map(renderTile)}</div>
      )}
      {/* Apps whose category was deleted/renamed away still show up */}
      {view === "category" && cat === "all" && filtered.some((a) => !categories.some((c) => c.id === a.category)) && (
        <section><h2 style={{ marginBottom: 8 }}>Uncategorized</h2><div className="tiles">{filtered.filter((a) => !categories.some((c) => c.id === a.category)).map(renderTile)}</div></section>
      )}
      {filtered.length === 0 && <div className="empty">No applications match. <button className="btn btn-sm" onClick={() => setEditing({ ...newApp(), name: q })}>Add “{q}”</button></div>}

      {editing && <AppEditor app={editing} isNew={!apps.some((a) => a.id === editing.id)} categories={catsSorted} onSave={save} onDelete={remove} onClose={closeEditor} onAddCategory={(name) => setCategories((cs) => [...cs, { id: name.toLowerCase().replace(/\s+/g, "-"), name, order: cs.length }])} />}
    </div>
  );
}
