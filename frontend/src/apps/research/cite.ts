// Minimal citation helpers for the prototype. Phase 5 replaces these with
// citeproc-js + CSL styles fed by the Zotero API.
import type { Reference } from "../../core/types";

export function citeKey(r: Reference): string {
  const first = r.authors.split(",")[0].trim().split(/\s+/)[0] ?? "anon";
  return `${first.toLowerCase().replace(/[^a-z]/g, "")}${r.year}`;
}

export function formatVancouver(r: Reference): string {
  const authors = r.authors.split(",").map((a) => a.trim()).filter(Boolean);
  const list = authors.length > 6 ? `${authors.slice(0, 6).join(", ")}, et al` : authors.join(", ");
  return `${list}. ${r.title}. ${r.journal}. ${r.year}.${r.doi ? ` doi:${r.doi}` : ""}${r.pmid ? ` PMID: ${r.pmid}` : ""}`;
}

export function formatAPA(r: Reference): string {
  const authors = r.authors.split(",").map((a) => a.trim()).filter(Boolean)
    .map((a) => { const [last, ini = ""] = a.split(/\s+/); return `${last}, ${ini.split("").map((c) => `${c}.`).join(" ")}`; });
  const list = authors.length > 1 ? `${authors.slice(0, -1).join(", ")}, & ${authors[authors.length - 1]}` : authors[0];
  return `${list} (${r.year}). ${r.title}. ${r.journal}.${r.doi ? ` https://doi.org/${r.doi}` : ""}`;
}

/** Replace [@key] markers with numbered Vancouver citations and build the bibliography. */
export function renderCitations(text: string, refs: Reference[], order: string[] = []): { text: string; order: string[] } {
  const keys = new Map(refs.map((r) => [citeKey(r), r]));
  const seen = [...order];
  const out = text.replace(/\[@([a-z0-9]+)\]/gi, (m, k: string) => {
    if (!keys.has(k)) return m;
    if (!seen.includes(k)) seen.push(k);
    return `[${seen.indexOf(k) + 1}]`;
  });
  return { text: out, order: seen };
}
