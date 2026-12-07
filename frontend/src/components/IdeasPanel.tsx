import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Icon } from "./Icon";
import { useOS } from "../core/os";
import { store, useCollection } from "../core/store";
import { ROUTES } from "../core/commands";
import { agoLabel } from "../core/dates";
import { editIdea, filterIdeas, ideaToTask, newIdea, pageTitle, pruneEmpty } from "../core/ideas";
import type { Idea } from "../core/types";

/**
 * Global Ideas side panel (Alt+I, the lightbulb in the top bar, or say "idea …").
 * The cursor is in the box as soon as it opens and every keystroke is saved,
 * so an idea is never lost to a closed panel. Each idea remembers the page it
 * was written on and when.
 */
export function IdeasPanel() {
  const os = useOS();
  const location = useLocation();
  const navigate = useNavigate();
  const [ideas] = useCollection("ideas");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<{ id: string; text: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = () => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (p) { store.set("ideas", (xs) => editIdea(xs, p.id, p.text)); setSaved(true); }
  };
  const focusBox = () => requestAnimationFrame(() => box.current?.focus());

  // Fresh, focused box each time the panel opens; tidy up when it closes.
  useEffect(() => {
    if (os.ideasOpen) { focusBox(); return; }
    flush();
    store.set("ideas", pruneEmpty);
    setCurrentId(null); setText(""); setSaved(false);
  }, [os.ideasOpen]);
  useEffect(() => () => flush(), []);

  if (!os.ideasOpen) return null;

  const current = ideas.find((i) => i.id === currentId);
  const onChange = (v: string) => {
    setText(v);
    if (!currentId) {
      if (!v.trim()) return;
      const path = location.pathname;
      const idea = newIdea(v, path, pageTitle(path, ROUTES));
      store.set("ideas", (xs) => [idea, ...xs]);
      setCurrentId(idea.id);
      setSaved(true);
      return;
    }
    pending.current = { id: currentId, text: v };
    setSaved(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 400);
  };
  const startNew = () => {
    flush();
    store.set("ideas", pruneEmpty);
    setCurrentId(null); setText(""); setSaved(false);
    focusBox();
  };
  const openIdea = (i: Idea) => {
    flush();
    setCurrentId(i.id); setText(i.text); setSaved(true);
    focusBox();
  };
  const close = () => os.setIdeasOpen(false);
  const toTask = (i: Idea) => {
    flush();
    const latest = store.get("ideas").find((x) => x.id === i.id) ?? i;
    if (!latest.text.trim()) return;
    const task = ideaToTask(latest);
    store.set("tasks", (ts) => [task, ...ts]);
    store.set("ideas", (xs) => xs.map((x) => (x.id === i.id ? { ...x, taskId: task.id } : x)));
    os.toast("Task added to your GTD inbox", { label: "Open inbox", run: () => navigate("/inbox") });
  };
  const remove = (i: Idea) => {
    flush();
    const before = store.get("ideas");
    store.set("ideas", (xs) => xs.filter((x) => x.id !== i.id));
    if (i.id === currentId) { setCurrentId(null); setText(""); }
    os.toast("Idea deleted", { label: "Undo", run: () => store.set("ideas", before) });
  };

  const list = filterIdeas(ideas, q).filter((i) => i.text.trim());
  return (
    <aside className="ideas-panel" role="dialog" aria-label="Ideas" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(); } }}>
      <div className="ideas-head">
        <Icon name="Lightbulb" size={16} />
        <h2>Ideas</h2>
        <span className="tiny muted ideas-status" aria-live="polite">{currentId ? (saved ? "Saved" : "Saving…") : ""}</span>
        <button className="icon-btn sm" onClick={startNew} title="New idea (Ctrl+Enter)" aria-label="New idea"><Icon name="Plus" size={14} /></button>
        <button className="icon-btn sm" onClick={close} title="Close (Esc)" aria-label="Close ideas"><Icon name="X" size={14} /></button>
      </div>
      <div className="ideas-editor">
        <textarea
          ref={box}
          className="textarea"
          rows={5}
          value={text}
          placeholder="Write it down. Saved as you type."
          aria-label={current ? "Edit idea" : "New idea"}
          onChange={(e) => onChange(e.target.value)}
          onBlur={flush}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); startNew(); } }}
        />
        <div className="tiny muted ideas-origin">
          {current
            ? <>From {current.pageTitle ?? current.page} · {new Date(current.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}{current.updatedAt ? " · edited" : ""}</>
            : <>Will be tagged with this page: {pageTitle(location.pathname, ROUTES)} · Ctrl+Enter for another</>}
        </div>
      </div>
      <div className="ideas-list-head">
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ideas" aria-label="Search ideas" />
      </div>
      <ul className="ideas-list">
        {list.map((i) => (
          <li key={i.id} className={i.id === currentId ? "active" : ""}>
            <button className="ideas-item" onClick={() => openIdea(i)} title="Edit">
              <span className="ideas-text">{i.text}</span>
              <span className="tiny muted">{i.pageTitle ?? i.page} · {agoLabel(i.createdAt)}</span>
            </button>
            <span className="ideas-actions">
              {i.taskId
                ? <span className="badge outline tiny" title="Already turned into a task"><Icon name="Check" size={11} />Task</span>
                : <button className="btn btn-sm btn-ghost" onClick={() => toTask(i)} title="Add to the GTD inbox as a task"><Icon name="ListChecks" size={13} />Make task</button>}
              <button className="icon-btn sm" onClick={() => remove(i)} aria-label="Delete idea" title="Delete"><Icon name="Trash2" size={13} /></button>
            </span>
          </li>
        ))}
        {!list.length && <li className="muted small ideas-empty">{q ? "No ideas match." : "No ideas yet. Alt+I opens this panel from anywhere; you can also say “idea …”."}</li>}
      </ul>
    </aside>
  );
}
