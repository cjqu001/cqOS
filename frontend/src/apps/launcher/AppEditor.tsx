import { useState } from "react";
import { Icon, PICKER_ICONS } from "../../components/Icon";
import { INTEGRATION_LABELS, LIFECYCLE_LABELS, type AppEntry, type Category, type IntegrationLevel, type Lifecycle } from "../../core/types";

interface Props {
  app: AppEntry;
  isNew: boolean;
  categories: Category[];
  onSave: (a: AppEntry) => void;
  onDelete: (a: AppEntry) => void;
  onClose: () => void;
  onAddCategory: (name: string) => void;
}

export function validateUrl(url: string): string | null {
  if (!url) return null;
  if (/^(https?|obsidian|zotero|mailto):/i.test(url)) {
    try { new URL(url); return null; } catch { return "That doesn’t look like a valid URL"; }
  }
  return "Start with http://, https:// or an app scheme like obsidian://";
}

export function AppEditor({ app, isNew, categories, onSave, onDelete, onClose, onAddCategory }: Props) {
  const [a, setA] = useState<AppEntry>(app);
  const [aliases, setAliases] = useState(app.aliases.join(", "));
  const [newCat, setNewCat] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const urlError = validateUrl(a.url);
  const set = <K extends keyof AppEntry>(k: K, v: AppEntry[K]) => setA((x) => ({ ...x, [k]: v }));
  const canSave = a.name.trim() && !urlError;

  const submit = () => {
    if (!canSave) return;
    onSave({ ...a, name: a.name.trim(), aliases: aliases.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean) });
  };

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={isNew ? "Add application" : `Edit ${app.name}`} style={{ width: "min(760px, 100%)" }}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <div className="dialog-head">
          <div className="tile-icon"><Icon name={a.icon} size={18} /></div>
          <h2>{isNew ? "Add application" : `Edit ${app.name}`}</h2>
          <button className="icon-btn" style={{ marginLeft: "auto" }} onClick={onClose} aria-label="Close"><Icon name="X" size={16} /></button>
        </div>
        <form className="dialog-body grid cols-2" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label className="field"><span>Display name *</span><input className="input" autoFocus value={a.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Jellyfin" /></label>
          <label className="field"><span>Category</span>
            <div className="row">
              <select className="select" value={a.category} onChange={(e) => set("category", e.target.value)}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                {!categories.some((c) => c.id === a.category) && <option value={a.category}>{a.category}</option>}
              </select>
            </div>
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}><span>Application URL {a.route && <span className="muted">(optional — built-in page: {a.route})</span>}</span>
            <input className="input" value={a.url} onChange={(e) => set("url", e.target.value.trim())} placeholder="https://jellyfin.home.example:8096" aria-invalid={!!urlError} />
            {urlError && <span className="tiny" style={{ color: "var(--red)" }}>{urlError}</span>}
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}><span>Description</span><input className="input" value={a.description} onChange={(e) => set("description", e.target.value)} /></label>
          <label className="field" style={{ gridColumn: "1 / -1" }}><span>Voice aliases (comma-separated) — “open {a.name || "…"}” always works</span>
            <input className="input" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="movies, media server" />
          </label>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <span>Icon — pick one, or type an emoji / image URL</span>
            <div className="row wrap" style={{ gap: 3 }}>
              {PICKER_ICONS.map((n) => (
                <button type="button" key={n} className={`icon-btn ${a.icon === n ? "on" : ""}`} onClick={() => set("icon", n)} aria-label={n} title={n} aria-pressed={a.icon === n}><Icon name={n} size={16} /></button>
              ))}
            </div>
            <input className="input" style={{ maxWidth: 360 }} value={PICKER_ICONS.includes(a.icon) ? "" : a.icon} onChange={(e) => set("icon", e.target.value || "Globe")} placeholder="🎬 or https://…/favicon.png" aria-label="Custom icon" />
          </div>
          <label className="field"><span>Integration level</span>
            <select className="select" value={a.integration} onChange={(e) => set("integration", Number(e.target.value) as IntegrationLevel)}>
              {(Object.keys(INTEGRATION_LABELS) as unknown as IntegrationLevel[]).map((k) => <option key={k} value={k}>{k}. {INTEGRATION_LABELS[k]}</option>)}
            </select>
          </label>
          <label className="field"><span>Status</span>
            <select className="select" value={a.lifecycle} onChange={(e) => set("lifecycle", e.target.value as Lifecycle)}>
              {(Object.keys(LIFECYCLE_LABELS) as Lifecycle[]).map((k) => <option key={k} value={k}>{LIFECYCLE_LABELS[k]}</option>)}
            </select>
          </label>
          <label className="field"><span>Open in</span>
            <select className="select" value={a.openIn} onChange={(e) => set("openIn", e.target.value as "same" | "new")}>
              <option value="new">New tab</option><option value="same">Current tab</option>
            </select>
          </label>
          <div className="field"><span>New category</span>
            <div className="row"><input className="input" value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="e.g. Games" />
              <button type="button" className="btn" disabled={!newCat.trim()} onClick={() => { onAddCategory(newCat.trim()); set("category", newCat.trim().toLowerCase().replace(/\s+/g, "-")); setNewCat(""); }}>Add</button></div>
          </div>
          <div className="row wrap" style={{ gridColumn: "1 / -1", gap: 16 }}>
            <label className="check"><input type="checkbox" checked={a.favorite} onChange={(e) => set("favorite", e.target.checked)} />Favorite</label>
            <label className="check"><input type="checkbox" checked={a.pinned} onChange={(e) => set("pinned", e.target.checked)} />Pin to top bar</label>
            <label className="check" title="Embed the app inside CQ OS (only works if the app allows framing)"><input type="checkbox" checked={a.embed} onChange={(e) => set("embed", e.target.checked)} />Embedded widget</label>
            <label className="check" title="Backend pings the URL and shows up/down"><input type="checkbox" checked={a.healthCheck} onChange={(e) => set("healthCheck", e.target.checked)} />Availability indicator</label>
          </div>
          <button type="submit" hidden />
        </form>
        <div className="dialog-foot">
          {!isNew && (confirmDelete
            ? <><span className="small" style={{ marginRight: "auto", color: "var(--red)" }}>Remove {app.name} from the launcher?</span><button className="btn" onClick={() => setConfirmDelete(false)}>Keep</button><button className="btn btn-danger" onClick={() => onDelete(app)}>Remove</button></>
            : <button className="btn btn-ghost btn-danger" style={{ marginRight: "auto" }} onClick={() => setConfirmDelete(true)}><Icon name="Trash2" size={14} />Remove</button>)}
          {!confirmDelete && <><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!canSave} onClick={submit}>{isNew ? "Add application" : "Save changes"}</button></>}
        </div>
      </div>
    </div>
  );
}
