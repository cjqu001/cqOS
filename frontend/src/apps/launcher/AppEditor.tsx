import { useState } from "react";
import { Icon, PICKER_ICONS } from "../../components/Icon";
import { useSettings } from "../../core/store";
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

const NEW_CATEGORY = "__new__";

/**
 * Add / edit a launcher tile. The everyday fields (name, link, category, icon, pin) are up front;
 * description, voice aliases, how it opens, embed/health check and integration level sit under "More options".
 */
export function AppEditor({ app, isNew, categories, onSave, onDelete, onClose, onAddCategory }: Props) {
  const [a, setA] = useState<AppEntry>(app);
  const [{ honorSameTab }] = useSettings();
  const [aliases, setAliases] = useState(app.aliases.join(", "));
  const [newCat, setNewCat] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickIcon, setPickIcon] = useState(false);
  const [more, setMore] = useState(false);
  const urlError = validateUrl(a.url);
  const set = <K extends keyof AppEntry>(k: K, v: AppEntry[K]) => setA((x) => ({ ...x, [k]: v }));
  const canSave = a.name.trim() && !urlError;
  const addCategory = () => {
    const name = newCat?.trim();
    if (!name) { setNewCat(null); return; }
    onAddCategory(name);
    set("category", name.toLowerCase().replace(/\s+/g, "-"));
    setNewCat(null);
  };

  const submit = () => {
    if (!canSave) return;
    onSave({ ...a, name: a.name.trim(), aliases: aliases.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean) });
  };

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog app-editor" role="dialog" aria-modal="true" aria-label={isNew ? "Add application" : `Edit ${app.name}`} style={{ width: "min(520px, 100%)" }}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <div className="dialog-head">
          <h2>{isNew ? "Add application" : `Edit ${app.name}`}</h2>
          <button className="icon-btn" style={{ marginLeft: "auto" }} onClick={onClose} aria-label="Close"><Icon name="X" size={16} /></button>
        </div>
        <form className="dialog-body app-editor-body" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="row" style={{ gap: 10, alignItems: "flex-end" }}>
            <div className="field" style={{ flex: "none" }}><span>Icon</span>
              <button type="button" className={`icon-btn app-editor-icon${pickIcon ? " on" : ""}`} onClick={() => setPickIcon((v) => !v)} aria-expanded={pickIcon} aria-label="Change icon" title="Change icon">
                <Icon name={a.icon} size={20} />
              </button>
            </div>
            <label className="field grow"><span>Name</span><input className="input" autoFocus value={a.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Jellyfin" /></label>
          </div>
          {pickIcon && (
            <div className="icon-picker">
              <div className="row wrap" style={{ gap: 3 }}>
                {PICKER_ICONS.map((n) => (
                  <button type="button" key={n} className={`icon-btn ${a.icon === n ? "on" : ""}`} onClick={() => { set("icon", n); setPickIcon(false); }} aria-label={n} title={n} aria-pressed={a.icon === n}><Icon name={n} size={16} /></button>
                ))}
              </div>
              <input className="input" value={PICKER_ICONS.includes(a.icon) ? "" : a.icon} onChange={(e) => set("icon", e.target.value || "Globe")} placeholder="Or paste an emoji or image link" aria-label="Custom icon" />
            </div>
          )}
          <label className="field"><span>Link</span>
            <input className="input" value={a.url} onChange={(e) => set("url", e.target.value.trim())} placeholder="https://jellyfin.home.example:8096" aria-invalid={!!urlError} />
            {urlError && <span className="tiny" style={{ color: "var(--red)" }}>{urlError}</span>}
            {a.route && !a.url && <span className="tiny muted">Optional: without a link it opens the built-in page.</span>}
          </label>
          <label className="field"><span>Category</span>
            {newCat === null
              ? (
                <select className="select" value={a.category} onChange={(e) => (e.target.value === NEW_CATEGORY ? setNewCat("") : set("category", e.target.value))}>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  {!categories.some((c) => c.id === a.category) && <option value={a.category}>{a.category}</option>}
                  <option value={NEW_CATEGORY}>+ New category…</option>
                </select>
              )
              : (
                <div className="row">
                  <input className="input grow" autoFocus value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category name" aria-label="New category name"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCategory(); } if (e.key === "Escape") { e.stopPropagation(); setNewCat(null); } }} />
                  <button type="button" className="btn" onClick={addCategory}>Add</button>
                  <button type="button" className="btn btn-ghost" onClick={() => setNewCat(null)}>Cancel</button>
                </div>
              )}
          </label>
          <label className="check"><input type="checkbox" checked={a.pinned} onChange={(e) => set("pinned", e.target.checked)} />Show in the top bar</label>

          <button type="button" className="btn btn-ghost app-editor-more" aria-expanded={more} onClick={() => setMore((v) => !v)}>
            <Icon name={more ? "ChevronDown" : "ChevronRight"} size={14} />More options
          </button>
          {more && (
            <div className="app-editor-advanced">
              <label className="field"><span>Description</span><input className="input" value={a.description} onChange={(e) => set("description", e.target.value)} /></label>
              <label className="field"><span>Extra voice names <span className="muted">(comma-separated; “open {a.name || "…"}” always works)</span></span>
                <input className="input" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="movies, media server" />
              </label>
              <div className="grid cols-2" style={{ gap: 12 }}>
                <label className="field"><span>Opens in{!honorSameTab && <span className="muted"> (all apps open in a new tab — change in Settings)</span>}</span>
                  <select className="select" disabled={!honorSameTab} value={honorSameTab ? a.openIn : "new"} onChange={(e) => set("openIn", e.target.value as "same" | "new")}>
                    <option value="new">New tab</option><option value="same">Current tab</option>
                  </select>
                </label>
                <label className="field"><span>Status</span>
                  <select className="select" value={a.lifecycle} onChange={(e) => set("lifecycle", e.target.value as Lifecycle)}>
                    {(Object.keys(LIFECYCLE_LABELS) as Lifecycle[]).map((k) => <option key={k} value={k}>{LIFECYCLE_LABELS[k]}</option>)}
                  </select>
                </label>
                <label className="field"><span>Integration level</span>
                  <select className="select" value={a.integration} onChange={(e) => set("integration", Number(e.target.value) as IntegrationLevel)}>
                    {(Object.keys(INTEGRATION_LABELS) as unknown as IntegrationLevel[]).map((k) => <option key={k} value={k}>{k}. {INTEGRATION_LABELS[k]}</option>)}
                  </select>
                </label>
              </div>
              <div className="row wrap" style={{ gap: 16 }}>
                <label className="check"><input type="checkbox" checked={a.favorite} onChange={(e) => set("favorite", e.target.checked)} />Favorite</label>
                <label className="check" title="Embed the app inside CQ OS (only works if the app allows framing)"><input type="checkbox" checked={a.embed} onChange={(e) => set("embed", e.target.checked)} />Embed inside CQ OS</label>
                <label className="check" title="Backend pings the link and shows up/down"><input type="checkbox" checked={a.healthCheck} onChange={(e) => set("healthCheck", e.target.checked)} />Show up/down status</label>
              </div>
            </div>
          )}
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
