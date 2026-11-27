import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { MockBanner, PageHead, Panel } from "../../components/ui";
import { agoLabel, shortDate } from "../../core/dates";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";
import type { FileArea, FileItem } from "../../core/types";

const AREAS: { id: FileArea | "recent" | "duplicates" | "suggestions" | "all"; label: string; icon: string }[] = [
  { id: "all", label: "All files", icon: "HardDrive" },
  { id: "inbox", label: "File inbox", icon: "Inbox" },
  { id: "recent", label: "Recently opened", icon: "Clock" },
  { id: "suggestions", label: "Suggested organization", icon: "Sparkles" },
  { id: "duplicates", label: "Duplicates", icon: "Copy" },
  { id: "projects", label: "Projects", icon: "FolderKanban" },
  { id: "reference", label: "Reference", icon: "Archive" },
  { id: "articles", label: "Academic articles", icon: "FileText" },
  { id: "personal", label: "Personal", icon: "User" },
  { id: "work", label: "Work", icon: "Briefcase" },
  { id: "financial", label: "Financial", icon: "Wallet" },
  { id: "archive", label: "Archive", icon: "Package" },
];

export function fileIcon(f: FileItem): string {
  return { pdf: "FileText", docx: "FileText", xlsx: "FileSpreadsheet", csv: "FileSpreadsheet", image: "FileImage", md: "NotebookPen", zip: "Package", other: "File" }[f.kind];
}

export function sizeLabel(kb: number): string {
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
}

export default function Files() {
  const [files] = useCollection("files");
  const [projects] = useCollection("projects");
  const [params, setParams] = useSearchParams();
  const os = useOS();
  const area = params.get("area") || (params.get("project") ? "all" : "all");
  const projectFilter = params.get("project");
  const [q, setQ] = useState("");
  const [selId, setSelId] = useState(params.get("file") ?? undefined);

  const list = files.filter((f) => {
    if (projectFilter && f.projectId !== projectFilter) return false;
    if (q && !(f.name + f.path + f.tags.join(" ")).toLowerCase().includes(q.toLowerCase())) return false;
    if (area === "all") return true;
    if (area === "recent") return !!f.lastOpened;
    if (area === "duplicates") return !!f.duplicateOf;
    if (area === "suggestions") return !!f.suggestion;
    return f.area === area;
  }).sort((a, b) => area === "recent" ? (b.lastOpened ?? "").localeCompare(a.lastOpened ?? "") : b.modified.localeCompare(a.modified));
  const sel = files.find((f) => f.id === selId);

  const accept = (f: FileItem) => {
    store.set("files", (fs) => fs.map((x) => x.id === f.id ? { ...x, name: f.suggestion?.name ?? x.name, path: f.suggestion?.folder ?? x.path, area: f.suggestion?.folder?.startsWith("/financial") ? "financial" : f.suggestion?.folder?.startsWith("/projects") ? "projects" : x.area, suggestion: undefined } : x));
    os.toast("Applied in the CQ OS index (sample only — your real files were not touched)");
  };
  const dedupe = (f: FileItem) => {
    store.set("files", (fs) => fs.filter((x) => x.id !== f.id));
    os.toast(`Removed duplicate entry “${f.name}” from the sample index`);
  };

  return (
    <div className="page">
      <PageHead title="Files & NAS" icon="HardDrive" sub="Central file organization across the NAS, desktop and project folders." />
      <div style={{ marginBottom: 12 }}><MockBanner>Sample file index only. CQ OS has not read or modified your real file system. Phase 3 adds a read-only NAS indexer (SMB/NFS mount or WebDAV), then opt-in organization.</MockBanner></div>
      <div className="grid" style={{ gridTemplateColumns: "230px minmax(0, 1fr) 320px", alignItems: "start" }}>
        <Panel title="Locations" icon="FolderOpen" flush>
          <ul className="list">
            {AREAS.map((a) => {
              const n = a.id === "all" ? files.length : a.id === "recent" ? files.filter((f) => f.lastOpened).length : a.id === "duplicates" ? files.filter((f) => f.duplicateOf).length : a.id === "suggestions" ? files.filter((f) => f.suggestion).length : files.filter((f) => f.area === a.id).length;
              return (
                <li key={a.id} className="list-row clickable small" onClick={() => setParams({ area: a.id })} style={area === a.id && !projectFilter ? { background: "var(--accent-soft)", color: "var(--accent-text)" } : undefined}>
                  <Icon name={a.icon} size={14} /><span className="grow">{a.label}</span><span className="tiny num">{n || ""}</span>
                </li>
              );
            })}
          </ul>
          <div className="tiny muted" style={{ padding: "8px 12px", borderTop: "1px solid var(--border)" }}>Tags: {Array.from(new Set(files.flatMap((f) => f.tags))).map((t) => <button key={t} className="badge outline" style={{ cursor: "pointer", margin: 2 }} onClick={() => setQ(t)}>{t}</button>)}</div>
        </Panel>
        <Panel title={projectFilter ? `Files for ${projects.find((p) => p.id === projectFilter)?.name}` : AREAS.find((a) => a.id === area)?.label} icon="List" flush
          actions={<input className="input" style={{ width: 220, height: 26 }} placeholder="Search files…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search files" />}>
          <div className="file-row tiny muted" style={{ borderTop: "none", fontWeight: 600 }}><span /><span>Name</span><span className="hide-sm">Location</span><span className="hide-sm">Modified</span><span>Size</span></div>
          {list.map((f) => (
            <div key={f.id} className="file-row clickable small" role="button" tabIndex={0} onClick={() => setSelId(f.id)} onKeyDown={(e) => e.key === "Enter" && setSelId(f.id)}
              style={{ background: sel?.id === f.id ? "var(--accent-soft)" : undefined, cursor: "pointer" }}>
              <Icon name={fileIcon(f)} size={15} className="muted" />
              <span className="truncate">{f.name} {f.duplicateOf && <span className="badge red">Duplicate</span>} {f.suggestion && <span className="badge violet"><Icon name="Sparkles" size={10} />Suggestion</span>}</span>
              <code className="tiny muted truncate hide-sm">{f.path}</code>
              <span className="tiny muted hide-sm">{shortDate(f.modified)}</span>
              <span className="tiny muted num">{sizeLabel(f.sizeKb)}</span>
            </div>
          ))}
          {!list.length && <div className="empty">No files here</div>}
        </Panel>
        <Panel title="Details" icon="Info">
          {sel ? (
            <div className="col" style={{ gap: 10 }}>
              <div className="row"><Icon name={fileIcon(sel)} size={28} className="muted" /><b className="grow" style={{ wordBreak: "break-word" }}>{sel.name}</b></div>
              <dl className="small" style={{ display: "grid", gridTemplateColumns: "80px 1fr", gap: "4px 8px", margin: 0 }}>
                <dt className="muted">Location</dt><dd style={{ margin: 0 }}><code>{sel.path}</code></dd>
                <dt className="muted">Size</dt><dd style={{ margin: 0 }}>{sizeLabel(sel.sizeKb)}</dd>
                <dt className="muted">Modified</dt><dd style={{ margin: 0 }}>{agoLabel(sel.modified)}</dd>
                <dt className="muted">Project</dt><dd style={{ margin: 0 }}>{sel.projectId ? <Link to={`/projects/${sel.projectId}`}>{projects.find((p) => p.id === sel.projectId)?.name}</Link> : "—"}</dd>
                <dt className="muted">Tags</dt><dd style={{ margin: 0 }}>{sel.tags.join(", ") || "—"}</dd>
              </dl>
              {sel.suggestion && (
                <div className="panel" style={{ padding: 10, background: "var(--violet-soft)", borderColor: "transparent" }}>
                  <div className="tiny" style={{ color: "var(--violet)", fontWeight: 650 }}><Icon name="Sparkles" size={11} /> Suggested organization (rule-based demo)</div>
                  {sel.suggestion.name && <div className="small">Rename → <b>{sel.suggestion.name}</b></div>}
                  {sel.suggestion.folder && <div className="small">Move → <code>{sel.suggestion.folder}</code></div>}
                  <div className="tiny muted" style={{ margin: "4px 0 8px" }}>{sel.suggestion.reason}</div>
                  <div className="row"><button className="btn btn-sm btn-primary" onClick={() => accept(sel)}>Accept</button><button className="btn btn-sm" onClick={() => store.set("files", (fs) => fs.map((x) => (x.id === sel.id ? { ...x, suggestion: undefined } : x)))}>Dismiss</button></div>
                </div>
              )}
              {sel.duplicateOf && (
                <div className="panel" style={{ padding: 10, background: "var(--red-soft)", borderColor: "transparent" }}>
                  <div className="small">Same size and name stem as <b>{files.find((f) => f.id === sel.duplicateOf)?.name}</b>.</div>
                  <button className="btn btn-sm" style={{ marginTop: 6 }} onClick={() => dedupe(sel)}>Remove duplicate entry</button>
                </div>
              )}
            </div>
          ) : <div className="empty small">Select a file</div>}
        </Panel>
      </div>
    </div>
  );
}
