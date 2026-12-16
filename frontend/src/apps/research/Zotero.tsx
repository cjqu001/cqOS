import { useState } from "react";
import { RESEARCH_TABS, RouteTabs } from "../../components/RouteTabs";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { MockBanner, PageHead, Panel, Seg } from "../../components/ui";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";
import { citeKey, formatAPA, formatVancouver } from "./cite";

export default function Zotero() {
  const [refs] = useCollection("references");
  const [projects] = useCollection("projects");
  const [manuscripts] = useCollection("manuscripts");
  const [params, setParams] = useSearchParams();
  const os = useOS();
  const collection = params.get("collection") || "all";
  const [selId, setSelId] = useState(params.get("ref") ?? refs[0]?.id);
  const [style, setStyle] = useState<"vancouver" | "apa">("vancouver");
  const [q, setQ] = useState("");
  const collections = Array.from(new Set(refs.map((r) => r.collection)));
  const list = refs.filter((r) => (collection === "all" || r.collection === collection) && (!q || (r.title + r.authors + r.journal).toLowerCase().includes(q.toLowerCase())));
  const sel = refs.find((r) => r.id === selId) ?? list[0];

  const insert = (msId: string) => {
    if (!sel) return;
    store.set("manuscripts", (ms) => ms.map((m) => m.id !== msId ? m : {
      ...m, sections: m.sections.map((s) => s.heading === "Discussion" ? { ...s, body: `${s.body}${s.body ? " " : ""}[@${citeKey(sel)}]` } : s),
    }));
    os.toast(`Inserted [@${citeKey(sel)}] into the Discussion`);
  };

  return (
    <div className="page">
      <RouteTabs tabs={RESEARCH_TABS} />
      <PageHead title="Zotero" icon="Library" sub="Reference library. Zotero remains the source of truth; CQ OS reads it and links references to projects and manuscripts."
        actions={<a className="btn" href="https://www.zotero.org/mylibrary" target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />Zotero web library</a>} />
      <div style={{ marginBottom: 12 }}><MockBanner>Mock adapter — sample references with placeholder DOIs. Planned: Zotero local API (desktop, localhost:23119) or Zotero Web API with your key.</MockBanner></div>
      <div className="grid" style={{ gridTemplateColumns: "220px minmax(0, 1fr) 360px", alignItems: "start" }}>
        <Panel title="Collections" icon="FolderOpen" flush>
          <ul className="list">
            {["all", ...collections].map((c) => (
              <li key={c} className="list-row clickable small" onClick={() => setParams(c === "all" ? {} : { collection: c })} style={collection === c ? { background: "var(--accent-soft)", color: "var(--accent-text)" } : undefined}>
                <Icon name={c === "all" ? "Library" : "FolderOpen"} size={13} /><span className="grow truncate">{c === "all" ? "My Library" : c}</span>
                <span className="tiny num">{c === "all" ? refs.length : refs.filter((r) => r.collection === c).length}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={`${list.length} items`} icon="List" flush>
          <div style={{ padding: "0 12px 8px" }}><input className="input" placeholder="Search title, author, journal…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search references" /></div>
          <ul className="list">
            {list.map((r) => (
              <li key={r.id} className="list-row clickable" onClick={() => setSelId(r.id)} style={sel?.id === r.id ? { background: "var(--accent-soft)" } : undefined}>
                <Icon name={r.hasPdf ? "FileText" : "File"} size={14} className="muted" />
                <div className="grow"><div className="truncate small" style={{ fontWeight: 550 }}>{r.title}</div><div className="tiny muted truncate">{r.authors} · {r.journal} · {r.year}</div></div>
                {!r.read && <i className="dot" style={{ background: "var(--blue)" }} title="Unread" />}
              </li>
            ))}
          </ul>
        </Panel>
        {sel && (
          <Panel title="Item" icon="Info">
            <div className="col" style={{ gap: 10 }}>
              <b>{sel.title}</b>
              <dl className="small" style={{ display: "grid", gridTemplateColumns: "80px 1fr", gap: "4px 8px", margin: 0 }}>
                <dt className="muted">Authors</dt><dd style={{ margin: 0 }}>{sel.authors}</dd>
                <dt className="muted">Journal</dt><dd style={{ margin: 0 }}><i>{sel.journal}</i>, {sel.year}</dd>
                {sel.doi && <><dt className="muted">DOI</dt><dd style={{ margin: 0 }}>{sel.doi}</dd></>}
                {sel.pmid && <><dt className="muted">PMID</dt><dd style={{ margin: 0 }}>{sel.pmid}</dd></>}
                <dt className="muted">Cite key</dt><dd style={{ margin: 0 }}><code>[@{citeKey(sel)}]</code></dd>
                <dt className="muted">Project</dt><dd style={{ margin: 0 }}>{sel.projectId ? <Link to={`/projects/${sel.projectId}`}>{projects.find((p) => p.id === sel.projectId)?.name}</Link> : "—"}</dd>
                <dt className="muted">Tags</dt><dd style={{ margin: 0 }}>{sel.tags.map((t) => <span key={t} className="badge" style={{ marginRight: 3 }}>{t}</span>)}</dd>
              </dl>
              <div className="row"><span className="small muted">Style</span><Seg label="Citation style" value={style} onChange={setStyle} items={[{ id: "vancouver", label: "Vancouver" }, { id: "apa", label: "APA" }]} /></div>
              <div className="panel small" style={{ padding: 10, background: "var(--surface-2)", lineHeight: 1.55 }}>{style === "vancouver" ? formatVancouver(sel) : formatAPA(sel)}</div>
              <div className="row wrap">
                <button className="btn btn-sm" onClick={() => { void navigator.clipboard?.writeText(style === "vancouver" ? formatVancouver(sel) : formatAPA(sel)); os.toast("Citation copied"); }}><Icon name="Copy" size={13} />Copy</button>
                {manuscripts.map((m) => <button key={m.id} className="btn btn-sm btn-primary" onClick={() => insert(m.id)}><Icon name="PenLine" size={13} />Cite in manuscript</button>)}
              </div>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
