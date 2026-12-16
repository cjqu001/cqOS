import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { useCollection } from "../../core/store";
import { hostOf, newReadingItem, readingPanelItems, setRead } from "../../core/readingList";

/** Reading List as a tall column beside the project panels: unread links top to bottom, tick when read. */
export function ReadingPanel({ query }: { query: string }) {
  const [items, setItems] = useCollection("reading");
  const { unread, readToday } = readingPanelItems(items, query);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const mark = (id: string, read: boolean) => setItems((list) => list.map((i) => (i.id === id ? setRead(i, read) : i)));
  const add = () => {
    const r = newReadingItem(url, items);
    setError(r.error ?? "");
    if (r.item) { const item = r.item; setItems((list) => [item, ...list]); setUrl(""); }
    else if (!r.error) setAdding(false);
  };

  return (
    <aside className="rlog-panel rlog-reading" aria-label="Reading List">
      <header className="rlog-head">
        <Link to="/reading" className="rlog-title" title="Open the Reading List page">Reading List</Link>
        <div className="rlog-sub"><Icon name="BookMarked" size={12} />{unread.length} unread</div>
      </header>
      <ul className="rlog-read-list">
        {unread.map((i) => (
          <li key={i.id} className="rlog-read">
            <button className="rlog-read-tick" onClick={() => mark(i.id, true)} aria-label={`Mark “${i.title}” read`} title="Mark read" />
            <div className="rlog-read-text">
              <a href={i.url} target="_blank" rel="noreferrer" onClick={() => mark(i.id, true)} title={i.url}>{i.title}</a>
              <span>{hostOf(i.url)}</span>
            </div>
          </li>
        ))}
        {readToday.map((i) => (
          <li key={i.id} className="rlog-read done">
            <button className="rlog-read-tick on" onClick={() => mark(i.id, false)} aria-label={`Mark “${i.title}” unread`} aria-pressed title="Mark unread"><Icon name="Check" size={10} /></button>
            <div className="rlog-read-text"><a href={i.url} target="_blank" rel="noreferrer">{i.title}</a><span>{hostOf(i.url)}</span></div>
          </li>
        ))}
        {!unread.length && !readToday.length && <li className="rlog-empty">{query.trim() ? "No matching links" : "Nothing to read"}</li>}
      </ul>
      {adding
        ? <>
          <input className="rlog-input" autoFocus placeholder="Paste a link, then Enter" aria-label="Add a link to the reading list" value={url}
            onChange={(e) => { setUrl(e.target.value); setError(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") add(); if (e.key === "Escape") { setUrl(""); setError(""); setAdding(false); } }}
            onBlur={() => { if (!url.trim()) setAdding(false); }} />
          {error && <div className="tiny" style={{ color: "var(--red)", marginTop: 4 }}>{error}</div>}
        </>
        : <button className="rlog-add" onClick={() => setAdding(true)}><Icon name="Plus" size={14} />Add link</button>}
    </aside>
  );
}
