// Universal search across local collections. Plain substring scoring for Phase 1;
// Phase 6 swaps in semantic search (local embeddings) behind the same function.
import type { Email, FileItem, Note, Project, Reference, Task } from "./types";

export interface SearchResult {
  key: string;
  group: string;
  title: string;
  sub?: string;
  icon: string;
  to: string;
  score: number;
}

interface Sources {
  tasks: Task[];
  projects: Project[];
  notes: Note[];
  refs: Reference[];
  files: FileItem[];
  emails: Email[];
}

function score(q: string, ...fields: (string | undefined)[]): number {
  let best = 0;
  fields.forEach((f, i) => {
    if (!f) return;
    const s = f.toLowerCase();
    const w = i === 0 ? 1 : 0.6;
    if (s === q) best = Math.max(best, 1 * w);
    else if (s.startsWith(q)) best = Math.max(best, 0.85 * w);
    else if (s.includes(` ${q}`)) best = Math.max(best, 0.75 * w);
    else if (s.includes(q)) best = Math.max(best, 0.6 * w);
    else {
      const words = q.split(/\s+/).filter(Boolean);
      if (words.length > 1 && words.every((x) => s.includes(x))) best = Math.max(best, 0.55 * w);
    }
  });
  return best;
}

export function searchAll(query: string, src: Sources): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: SearchResult[] = [];
  src.projects.forEach((p) => { const s = score(q, p.name, p.description, p.category); if (s) out.push({ key: `p:${p.id}`, group: "Projects", title: p.name, sub: p.category, icon: "FolderKanban", to: `/projects/${p.id}`, score: s + 0.05 }); });
  src.tasks.filter((t) => t.status !== "trash").forEach((t) => { const s = score(q, t.title, t.notes, t.context); if (s) out.push({ key: `t:${t.id}`, group: "Tasks", title: t.title, sub: t.status, icon: "ListChecks", to: t.status === "inbox" ? "/inbox" : "/tasks", score: s }); });
  src.notes.forEach((n) => { const s = score(q, n.title, n.body, n.tags.join(" ")); if (s) out.push({ key: `n:${n.id}`, group: "Notes", title: n.title, sub: n.folder, icon: "Gem", to: `/knowledge?note=${n.id}`, score: s }); });
  src.refs.forEach((r) => { const s = score(q, r.title, `${r.authors} ${r.journal} ${r.year}`, r.tags.join(" ")); if (s) out.push({ key: `r:${r.id}`, group: "References", title: r.title, sub: `${r.authors.split(",")[0]} ${r.year}`, icon: "Library", to: `/zotero?ref=${r.id}`, score: s }); });
  src.files.forEach((f) => { const s = score(q, f.name, f.path, f.tags.join(" ")); if (s) out.push({ key: `f:${f.id}`, group: "Files", title: f.name, sub: f.path, icon: "FileText", to: `/files?file=${f.id}`, score: s }); });
  src.emails.forEach((e) => { const s = score(q, e.subject, `${e.from} ${e.snippet}`); if (s) out.push({ key: `e:${e.id}`, group: "Email", title: e.subject, sub: e.from, icon: "Mail", to: `/email?id=${e.id}`, score: s }); });
  return out.sort((a, b) => b.score - a.score);
}
