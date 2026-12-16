import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Empty, PageHead, Seg } from "../../components/ui";
import { useBackend } from "../../core/backend";
import { useCollection } from "../../core/store";
import { filterReading, hostOf, newReadingItem, setRead, syncChromeReading, type ReadingFilter, type ReadingItem } from "../../core/readingList";

const ago = (iso?: string) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString();
};
const savedOn = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });

/** Chrome's Reading List, imported automatically, plus anything added by hand. */
export default function ReadingList() {
  const [items, setItems] = useCollection("reading");
  const [meta] = useCollection("readingMeta");
  const backend = useBackend();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<ReadingFilter>("unread");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [newUrl, setNewUrl] = useState("");
  const asked = useRef(false);

  const sync = async () => {
    setBusy(true);
    const r = await syncChromeReading();
    setBusy(false);
    setNotice(r.ok ? (r.added ? `Imported ${r.added} new item${r.added === 1 ? "" : "s"} from Chrome.` : "Up to date with Chrome.") : r.error ?? "Import failed.");
  };

  // Import on open (and when asked by voice: /reading?sync=1), once the backend is up.
  useEffect(() => {
    if (!backend.ok || asked.current) return;
    asked.current = true;
    if (params.get("sync")) { const p = new URLSearchParams(params); p.delete("sync"); setParams(p, { replace: true }); }
    void sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend.ok]);

  const patch = (id: string, p: Partial<ReadingItem>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const remove = (id: string) => setItems((list) => list.filter((i) => i.id !== id));
  const markRead = (id: string, read: boolean) => setItems((list) => list.map((i) => (i.id === id ? setRead(i, read) : i)));
  const add = () => {
    const { item, error } = newReadingItem(newUrl, items);
    if (error) { setNotice(error); if (error.startsWith("Already")) setNewUrl(""); return; }
    if (!item) return;
    setItems((list) => [item, ...list]);
    setNewUrl("");
  };

  const shown = filterReading(items, filter, query);
  const count = (f: ReadingFilter) => filterReading(items, f, "").length;
  const fromChrome = items.filter((i) => i.source === "chrome").length;

  return (
    <div className="page reading">
      <PageHead title="Reading List" icon="BookMarked"
        sub={<>From Chrome · {fromChrome} imported · last import {ago(meta.lastSync)}{meta.profiles?.length ? ` · profiles: ${meta.profiles.map((p) => `${p.name} (${p.count})`).join(", ")}` : ""}</>}
        actions={
          <button className="btn" onClick={() => void sync()} disabled={busy || !backend.ok} title={backend.ok ? "Read Chrome's reading list again now" : "Start the CQ OS backend to import from Chrome"}>
            <Icon name="RefreshCw" size={14} />{busy ? "Importing…" : "Import from Chrome"}
          </button>
        } />

      {backend.checked && !backend.ok && (
        <div className="confirm-strip import-panel" role="status">
          <Icon name="Info" size={16} />
          <span className="grow">Importing from Chrome needs the CQ OS backend running on the same computer as Chrome (it reads Chrome's profile folder; nothing leaves this machine). The list below is the last import.</span>
        </div>
      )}
      {notice && (
        <div className={`confirm-strip import-panel${notice.startsWith("Imported") || notice.startsWith("Up to date") ? " ok" : ""}`} role="status">
          <span className="grow">{notice}</span>
          <button className="icon-btn sm" onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="X" size={14} /></button>
        </div>
      )}
      {!notice && meta.lastError && backend.ok && <p className="tiny" style={{ color: "var(--amber)" }}>Last import problem: {meta.lastError}</p>}

      <div className="row wrap" style={{ marginBottom: 12 }}>
        <Seg label="Show" value={filter} onChange={setFilter} items={[
          { id: "unread", label: `Unread ${count("unread")}` }, { id: "read", label: `Read ${count("read")}` }, { id: "all", label: "All" }, { id: "archived", label: `Archived ${count("archived")}` },
        ]} />
        <input className="input grow" style={{ minWidth: 160, maxWidth: 320 }} type="search" placeholder="Search titles and links…" aria-label="Search reading list" value={query} onChange={(e) => setQuery(e.target.value)} />
        <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className="input" style={{ width: 260 }} placeholder="Add a link by hand" aria-label="Add a link" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} />
          <button className="btn" type="submit" disabled={!newUrl.trim()}><Icon name="Plus" size={14} />Add</button>
        </form>
      </div>

      {shown.length
        ? (
          <ul className="reading-list">
            {shown.map((i) => (
              <li key={i.id} className={`reading-item${i.read ? " read" : ""}`}>
                <button className={`tick ${i.read ? "done" : ""}`} aria-pressed={i.read} aria-label={i.read ? `Mark “${i.title}” unread` : `Mark “${i.title}” read`} onClick={() => markRead(i.id, !i.read)} />
                <Icon name="Globe" size={15} className="muted reading-favicon" aria-hidden />
                <div className="grow" style={{ minWidth: 0 }}>
                  <a href={i.url} target="_blank" rel="noreferrer" className="reading-title" onClick={() => { if (!i.read) markRead(i.id, true); }}>{i.title}</a>
                  <div className="tiny muted reading-meta">
                    <span>{hostOf(i.url)}</span>
                    <span>· saved {savedOn(i.added)}</span>
                    {i.source === "chrome" ? <span>· Chrome{i.profile ? ` (${i.profile})` : ""}</span> : <span>· added here</span>}
                    {i.goneFromChrome && <span className="badge" title="No longer in Chrome's reading list">removed in Chrome</span>}
                  </div>
                </div>
                {i.archived
                  ? <button className="btn btn-ghost btn-sm" onClick={() => patch(i.id, { archived: false })}>Restore</button>
                  : <button className="icon-btn sm" title="Archive" aria-label={`Archive ${i.title}`} onClick={() => patch(i.id, { archived: true })}><Icon name="Archive" size={14} /></button>}
                {(i.archived || i.source === "manual" || i.goneFromChrome) && (
                  <button className="icon-btn sm" title={i.source === "chrome" && !i.goneFromChrome ? "Remove (it comes back on the next import while it's in Chrome)" : "Remove"} aria-label={`Remove ${i.title}`} onClick={() => remove(i.id)}><Icon name="Trash2" size={14} /></button>
                )}
              </li>
            ))}
          </ul>
        )
        : <Empty>{items.length ? "Nothing here with this filter." : backend.ok ? "Chrome's reading list is empty. Save a page in Chrome (bookmark star → Add to reading list) and it shows up here." : "No items yet. Start the backend to import Chrome's reading list, or add a link by hand."}</Empty>}
    </div>
  );
}
