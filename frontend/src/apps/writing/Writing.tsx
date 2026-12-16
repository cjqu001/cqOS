import { useEffect, useRef, useState } from "react";
import { RESEARCH_TABS, RouteTabs } from "../../components/RouteTabs";
import { Link, useParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Avatars, Bar, PageHead, Seg, Tabs } from "../../components/ui";
import { agoLabel, uid } from "../../core/dates";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";
import type { Manuscript } from "../../core/types";
import { citeKey, formatVancouver, renderCitations } from "../research/cite";

export function wordCount(s: string): number {
  return s.trim() ? s.trim().split(/\s+/).length : 0;
}

export function toMarkdown(m: Manuscript, refsText: string[]): string {
  return [`# ${m.title}`, "", m.authors.join(", "), "", ...m.sections.flatMap((s) => [`## ${s.heading}`, "", s.body, ""]), "## References", "", ...refsText.map((r, i) => `${i + 1}. ${r}`)].join("\n");
}

type Side = "comments" | "refs" | "versions" | "export";

export default function Writing() {
  const { id } = useParams();
  const [manuscripts] = useCollection("manuscripts");
  const [refs] = useCollection("references");
  const [projects] = useCollection("projects");
  const os = useOS();
  const m = manuscripts.find((x) => x.id === id) ?? manuscripts[0];
  const [side, setSide] = useState<Side>("comments");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [saved, setSaved] = useState<string>(new Date().toISOString());
  const [comment, setComment] = useState("");
  const [activeSec, setActiveSec] = useState<string>(m?.sections[0]?.id ?? "");
  const [track, setTrack] = useState(false);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!m) return <div className="page">No manuscripts yet.</div>;

  const project = projects.find((p) => p.id === m.projectId);
  const prefs = refs.filter((r) => r.projectId === m.projectId);
  const total = m.sections.filter((s) => s.heading !== "Abstract").reduce((n, s) => n + wordCount(s.body), 0);
  const save = (patch: Partial<Manuscript>) => store.set("manuscripts", (ms) => ms.map((x) => (x.id === m.id ? { ...x, ...patch, updated: new Date().toISOString() } : x)));
  const updateSection = (sid: string, body: string) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      save({ sections: m.sections.map((s) => (s.id === sid ? { ...s, body } : s)) });
      setSaved(new Date().toISOString());
    }, 600);
  };

  // Numbered citations in reading order across sections.
  let order: string[] = [];
  const rendered = m.sections.map((s) => { const r = renderCitations(s.body, refs, order); order = r.order; return { ...s, body: r.text }; });
  const bib = order.map((k) => refs.find((r) => citeKey(r) === k)).filter(Boolean).map((r) => formatVancouver(r!));

  const exportMd = () => {
    const blob = new Blob([toMarkdown({ ...m, sections: rendered }, bib)], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${m.title.slice(0, 40).replace(/[^a-z0-9]+/gi, "-")}.md`;
    a.click();
  };

  const insertCite = (key: string) => {
    const s = m.sections.find((x) => x.id === activeSec) ?? m.sections[0];
    save({ sections: m.sections.map((x) => (x.id === s.id ? { ...x, body: `${x.body}${x.body ? " " : ""}[@${key}]` } : x)) });
    os.toast(`Cited [@${key}] in ${s.heading}`);
  };

  const open = m.comments.filter((c) => !c.resolved);

  return (
    <div className="page">
      <RouteTabs tabs={RESEARCH_TABS} />
      <div className="small muted" style={{ marginBottom: 6 }}><Link to="/research">Research</Link> / {project ? <Link to={`/projects/${project.id}`}>{project.name}</Link> : "—"}</div>
      <PageHead title="Academic Writing" icon="PenLine"
        sub={<span className="row wrap" style={{ gap: 8 }}><span className="badge accent">{m.status}</span><span>{m.journal}</span><span className="muted">· {total.toLocaleString()} / {m.wordTarget.toLocaleString()} words</span><span className="muted">· autosaved {agoLabel(saved)}</span></span>}
        actions={<><Avatars ids={project?.collaborators ?? []} /><Seg label="Mode" value={mode} onChange={setMode} items={[{ id: "edit", label: "Edit", icon: "Pencil" }, { id: "preview", label: "Preview", icon: "Eye" }]} /></>} />

      <div className="editor-shell">
        <aside className="editor-outline" aria-label="Manuscript outline">
          <div className="tiny muted" style={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 6 }}>Structure</div>
          <ul className="list">
            {m.sections.map((s) => {
              const wc = wordCount(s.body);
              return (
                <li key={s.id}>
                  <a href={`#sec-${s.id}`} className="row small" onClick={() => setActiveSec(s.id)} style={{ padding: "5px 6px", borderRadius: 5, color: "var(--text)", background: activeSec === s.id ? "var(--accent-soft)" : undefined }}>
                    <Icon name={wc ? "CheckCircle2" : "Circle"} size={13} className={wc ? "" : "muted"} />
                    <span className="grow">{s.heading}</span>
                    <span className="tiny muted num">{wc}</span>
                  </a>
                </li>
              );
            })}
            <li className="row small muted" style={{ padding: "5px 6px" }}><Icon name="Library" size={13} /><span className="grow">References</span><span className="tiny num">{bib.length}</span></li>
          </ul>
          <div className="divider" />
          <div className="small"><div className="row"><span className="grow muted">Word target</span><span className="num">{Math.round((total / m.wordTarget) * 100)}%</span></div><Bar value={total / m.wordTarget} /></div>
          <div className="divider" />
          <div className="tiny muted" style={{ lineHeight: 1.6 }}>
            <b>Template:</b> {m.journal}<br />Abstract ≤ 250 words · IMRaD · Vancouver references
          </div>
        </aside>

        <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <div className="toolbar" role="toolbar" aria-label="Formatting">
            <button className="icon-btn" title="Bold (rich text — Phase 5)" disabled><b>B</b></button>
            <button className="icon-btn" title="Italic (rich text — Phase 5)" disabled><i>I</i></button>
            <span className="dock-sep" />
            <button className="btn btn-sm btn-ghost" onClick={() => setSide("refs")}><Icon name="Library" size={13} />Cite</button>
            <button className="btn btn-sm btn-ghost" disabled title="Phase 5"><Icon name="LayoutGrid" size={13} />Table</button>
            <button className="btn btn-sm btn-ghost" disabled title="Phase 5"><Icon name="Image" size={13} />Figure</button>
            <button className="btn btn-sm btn-ghost" onClick={() => setSide("comments")}><Icon name="MessageSquare" size={13} />Comment</button>
            <span className="spacer" />
            <label className="check small" title="Concept toggle — real track changes arrive with ProseMirror + Yjs (Phase 5)"><input type="checkbox" checked={track} onChange={(e) => setTrack(e.target.checked)} />Track changes</label>
          </div>
          <article className="editor-doc">
            <div className="ms-title">{m.title}</div>
            <div className="small muted" style={{ fontFamily: "Georgia, serif" }}>{m.authors.join(", ")}</div>
            {track && <div className="mock-banner" style={{ marginTop: 10 }}><Icon name="Info" size={13} />Track-changes preview: suggestions would appear inline with author colours. <span style={{ background: "var(--green-soft)", color: "var(--green)", padding: "0 3px" }}>+ inserted by Ben</span> <span style={{ textDecoration: "line-through", color: "var(--red)" }}>deleted by Amara</span></div>}
            {(mode === "edit" ? m.sections : rendered).map((s) => {
              const sc = m.comments.filter((c) => c.sectionId === s.id && !c.resolved);
              return (
                <section key={s.id} id={`sec-${s.id}`}>
                  <h3 className="sec row">{s.heading}{sc.length > 0 && <span className="badge amber" title={`${sc.length} open comments`}><Icon name="MessageSquare" size={10} />{sc.length}</span>}</h3>
                  {mode === "edit" ? (
                    <Editable
                      text={s.body}
                      label={`${s.heading} section`}
                      placeholder={`Write the ${s.heading.toLowerCase()}…`}
                      onFocus={() => setActiveSec(s.id)}
                      onChange={(t) => updateSection(s.id, t)}
                    />
                  ) : (
                    <p style={{ fontFamily: "Georgia, serif", fontSize: 15, lineHeight: 1.7 }}>{s.body || <span className="muted">(empty)</span>}</p>
                  )}
                </section>
              );
            })}
            {mode === "preview" && (
              <section><h3 className="sec">References</h3><ol style={{ fontFamily: "Georgia, serif", fontSize: 13.5, lineHeight: 1.6, paddingLeft: 22 }}>{bib.map((b, i) => <li key={i}>{b}</li>)}</ol></section>
            )}
          </article>
        </div>

        <aside className="editor-side" aria-label="Manuscript tools">
          <Tabs value={side} onChange={setSide} items={[{ id: "comments", label: "Comments", count: open.length }, { id: "refs", label: "Refs" }, { id: "versions", label: "History" }, { id: "export", label: "Export" }]} />
          {side === "comments" && (
            <div className="col">
              {m.comments.map((c) => (
                <div key={c.id} className="panel" style={{ padding: 9, opacity: c.resolved ? 0.55 : 1 }}>
                  <div className="row tiny"><b>{c.author}</b><span className="muted">on {m.sections.find((s) => s.id === c.sectionId)?.heading} · {agoLabel(c.at)}</span></div>
                  <div className="small" style={{ margin: "4px 0" }}>{c.text}</div>
                  <button className="btn btn-sm btn-ghost" onClick={() => save({ comments: m.comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)) })}>{c.resolved ? "Reopen" : "Resolve"}</button>
                </div>
              ))}
              <textarea className="textarea" rows={2} placeholder={`Comment on ${m.sections.find((s) => s.id === activeSec)?.heading ?? "section"}…`} value={comment} onChange={(e) => setComment(e.target.value)} />
              <button className="btn btn-sm" disabled={!comment.trim()} onClick={() => { save({ comments: [...m.comments, { id: uid("cm"), author: "You", sectionId: activeSec, text: comment.trim(), resolved: false, at: new Date().toISOString() }] }); setComment(""); }}>Add comment</button>
            </div>
          )}
          {side === "refs" && (
            <div className="col">
              <div className="tiny muted">From Zotero collection “{project?.zoteroCollection}”. Click to cite in the active section ({m.sections.find((s) => s.id === activeSec)?.heading}).</div>
              {prefs.map((r) => (
                <button key={r.id} className="tile" style={{ minHeight: 0, padding: 8 }} onClick={() => insertCite(citeKey(r))}>
                  <span className="small" style={{ fontWeight: 550 }}>{r.title}</span>
                  <span className="tiny muted">{r.authors.split(",")[0]} et al. {r.year} · <code>[@{citeKey(r)}]</code></span>
                </button>
              ))}
              <Link to="/zotero" className="btn btn-sm">Open Zotero library</Link>
            </div>
          )}
          {side === "versions" && (
            <div className="col">
              <button className="btn btn-sm" onClick={() => { save({ versions: [{ id: uid("v"), at: new Date().toISOString(), label: "Manual snapshot", author: "You" }, ...m.versions] }); os.toast("Version saved"); }}><Icon name="Archive" size={13} />Save version</button>
              <ul className="list">{m.versions.map((v) => <li key={v.id} className="row small" style={{ padding: "6px 0", borderTop: "1px solid var(--border)" }}><Icon name="Clock" size={12} className="muted" /><span className="grow">{v.label}</span><span className="tiny muted">{v.author} · {agoLabel(v.at)}</span></li>)}</ul>
              <div className="tiny muted">Phase 5: full diff & restore via Yjs snapshots.</div>
            </div>
          )}
          {side === "export" && (
            <div className="col">
              <button className="btn btn-primary btn-sm" onClick={exportMd}><Icon name="Download" size={13} />Markdown (.md)</button>
              {["DOCX (Pandoc)", "PDF (Pandoc)", "LaTeX (Pandoc)", "Journal submission package"].map((x) => <button key={x} className="btn btn-sm" disabled title="Runs through the backend Pandoc service — Phase 5">{x}</button>)}
              <div className="tiny muted">Pandoc 3 is installed on this machine; the backend export endpoint is planned for Phase 5.</div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Uncontrolled contentEditable: React never rewrites the DOM while you type. */
function Editable({ text, label, placeholder, onFocus, onChange }: { text: string; label: string; placeholder: string; onFocus: () => void; onChange: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerText !== text) el.innerText = text;
  }, [text]);
  return <div ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label} data-placeholder={placeholder}
    onFocus={onFocus} onInput={(e) => onChange((e.target as HTMLElement).innerText)} />;
}
