import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { PageHead, Panel } from "../../components/ui";
import { agoLabel, uid } from "../../core/dates";
import { useCollection } from "../../core/store";
import type { Note } from "../../core/types";

/** Tiny Markdown renderer for notes: headings, lists, bold, code, [[wiki links]]. */
export function Markdown({ text, onLink }: { text: string; onLink?: (title: string) => void }) {
  const inline = (s: string, key: number): ReactNode[] => {
    const parts = s.split(/(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((p, i) => {
      if (p.startsWith("[[")) { const t = p.slice(2, -2); return <a key={`${key}-${i}`} href="#" onClick={(e) => { e.preventDefault(); onLink?.(t); }} className="cite">{t}</a>; }
      if (p.startsWith("**")) return <b key={`${key}-${i}`}>{p.slice(2, -2)}</b>;
      if (p.startsWith("`")) return <code key={`${key}-${i}`}>{p.slice(1, -1)}</code>;
      return p;
    });
  };
  const out: ReactNode[] = [];
  let list: ReactNode[] = [];
  let ordered = false;
  const flush = () => { if (list.length) { out.push(ordered ? <ol key={`L${out.length}`}>{list}</ol> : <ul key={`L${out.length}`}>{list}</ul>); list = []; } };
  text.split("\n").forEach((line, i) => {
    const h = line.match(/^(#{1,3}) (.*)/);
    const li = line.match(/^\s*[-*] (.*)/);
    const oli = line.match(/^\s*\d+\. (.*)/);
    if (h) { flush(); const L = `h${h[1].length + 1}` as "h2"; out.push(<L key={`x${i}`} style={{ margin: "12px 0 6px" }}>{inline(h[2], i)}</L>); }
    else if (li) { if (ordered) flush(); ordered = false; list.push(<li key={i}>{inline(li[1], i)}</li>); }
    else if (oli) { if (!ordered) flush(); ordered = true; list.push(<li key={i}>{inline(oli[1], i)}</li>); }
    else if (line.trim()) { flush(); out.push(<p key={`x${i}`} style={{ margin: "6px 0" }}>{inline(line, i)}</p>); }
    else flush();
  });
  flush();
  return <div style={{ lineHeight: 1.65 }}>{out}</div>;
}

export default function Knowledge() {
  const [notes, setNotes] = useCollection("notes");
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(false);
  const sel = notes.find((n) => n.id === params.get("note")) ?? notes[0];
  const folders = Array.from(new Set(notes.map((n) => n.folder))).sort();
  const filtered = notes.filter((n) => !q || (n.title + n.body + n.tags.join(" ")).toLowerCase().includes(q.toLowerCase()));
  const backlinks = sel ? notes.filter((n) => n.body.includes(`[[${sel.title}]]`) || n.links.includes(sel.id)).filter((n) => n.id !== sel.id) : [];
  const open = (id: string) => setParams({ note: id });
  const byTitle = (t: string) => { const n = notes.find((x) => x.title.toLowerCase() === t.toLowerCase()); if (n) open(n.id); };

  const add = () => {
    const n: Note = { id: uid("n"), title: "Untitled note", folder: "Inbox", tags: [], body: "# Untitled note\n\n", links: [], updated: new Date().toISOString() };
    setNotes((ns) => [n, ...ns]);
    open(n.id);
    setEdit(true);
  };

  return (
    <div className="page">
      <PageHead title="Knowledge Base" icon="Gem" sub="Markdown notes. Phase 3 reads your Obsidian vault directly from disk/NAS — files stay plain Markdown."
        actions={<><a className="btn" href="obsidian://open"><Icon name="ExternalLink" size={14} />Open Obsidian</a><button className="btn btn-primary" onClick={add}><Icon name="Plus" size={14} />New note</button></>} />
      <div className="grid" style={{ gridTemplateColumns: "280px minmax(0, 1fr) 260px", alignItems: "start" }}>
        <Panel title="Vault (sample)" icon="FolderOpen" flush>
          <div style={{ padding: "0 12px 8px" }}><input className="input" placeholder="Search notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search notes" /></div>
          {folders.map((f) => {
            const items = filtered.filter((n) => n.folder === f);
            if (!items.length) return null;
            return (
              <div key={f}>
                <div className="tiny muted row" style={{ padding: "6px 12px 2px", fontWeight: 600 }}><Icon name="FolderOpen" size={12} />{f}</div>
                <ul className="list">{items.map((n) => <li key={n.id} className="list-row clickable small" onClick={() => open(n.id)} style={sel?.id === n.id ? { background: "var(--accent-soft)" } : undefined}><Icon name="FileText" size={13} className="muted" /><span className="grow truncate">{n.title}</span></li>)}</ul>
              </div>
            );
          })}
        </Panel>
        {sel && (
          <Panel title={sel.title} icon="FileText" actions={<button className="btn btn-sm" onClick={() => setEdit((v) => !v)}><Icon name={edit ? "Eye" : "Pencil"} size={13} />{edit ? "Preview" : "Edit"}</button>}>
            <div className="tiny muted" style={{ marginBottom: 8 }}>{sel.folder} · updated {agoLabel(sel.updated)} · {sel.tags.map((t) => `#${t}`).join(" ")}</div>
            {edit ? (
              <div className="col">
                <input className="input" value={sel.title} onChange={(e) => setNotes((ns) => ns.map((n) => (n.id === sel.id ? { ...n, title: e.target.value } : n)))} aria-label="Title" />
                <textarea className="textarea" rows={18} style={{ fontFamily: "var(--mono)", fontSize: 12.5 }} value={sel.body} onChange={(e) => setNotes((ns) => ns.map((n) => (n.id === sel.id ? { ...n, body: e.target.value, updated: new Date().toISOString() } : n)))} aria-label="Note body" />
              </div>
            ) : <Markdown text={sel.body} onLink={byTitle} />}
          </Panel>
        )}
        <div className="col" style={{ gap: "var(--gap)" }}>
          <Panel title="Backlinks" icon="Link2" flush>
            <ul className="list">{backlinks.map((n) => <li key={n.id} className="list-row clickable small" onClick={() => open(n.id)}>{n.title}</li>)}</ul>
            {!backlinks.length && <div className="empty small">No backlinks</div>}
          </Panel>
          <Panel title="Tags" icon="Tag">
            <div className="row wrap" style={{ gap: 4 }}>{Array.from(new Set(notes.flatMap((n) => n.tags))).map((t) => <button key={t} className="badge outline" style={{ cursor: "pointer" }} onClick={() => setQ(t)}>#{t}</button>)}</div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
