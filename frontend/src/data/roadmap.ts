export type ItemStatus = "done" | "in-progress" | "planned" | "blocked";

export interface Phase {
  id: number;
  name: string;
  theme: string;
  color: string;
  items: { t: string; s: ItemStatus; note?: string }[];
}

export const PHASES: Phase[] = [
  { id: 0, name: "Existing apps", theme: "Already running — integrate, don’t rebuild", color: "var(--lc-existing)", items: [
    { t: "Habit tracker", s: "done" }, { t: "Financial dashboard", s: "done" }, { t: "Audiobook app", s: "done" }, { t: "Jellyfin, readers", s: "done" }, { t: "Website & blog", s: "done" }, { t: "Research database", s: "done" },
  ] },
  { id: 1, name: "Phase 1 — Foundation & visualization", theme: "Initial prototype", color: "var(--lc-phase1)", items: [
    { t: "Dashboard (habits → work → important)", s: "done" }, { t: "Customizable launcher", s: "done" }, { t: "GTD inbox, tasks, reviews", s: "done" },
    { t: "Project management prototype", s: "done" }, { t: "Academic writing prototype", s: "done" }, { t: "Voice navigation (local Whisper)", s: "done" },
    { t: "Mock integrations", s: "done" }, { t: "Visual docs + PDF design book", s: "done" }, { t: "Public demo (GitHub Pages)", s: "done" },
    { t: "Microphone verification on your hardware", s: "in-progress", note: "Pipeline tested with synthesized speech; live mic needs you" },
  ] },
  { id: 2, name: "Phase 2 — Daily organization", theme: "Functional integrations", color: "var(--blue)", items: [
    { t: "Habit tracker API adapter", s: "done", note: "Read + log + quick-add, incl. voice; profile picker" }, { t: "Financial dashboard link/summary", s: "blocked", note: "Needs URL" },
    { t: "Google Calendar + Gmail", s: "planned", note: "OAuth client in your Google account" }, { t: "Outlook × 5 (Microsoft Graph)", s: "blocked", note: "Institutional IT approval likely needed" },
    { t: "Functional project management", s: "planned" }, { t: "Improved registry & health checks", s: "planned" },
  ] },
  { id: 3, name: "Phase 3 — Knowledge & research", theme: "Search everything you own", color: "var(--violet)", items: [
    { t: "Obsidian vault reader", s: "planned" }, { t: "Zotero local/web API", s: "planned" }, { t: "Academic PDF index", s: "planned" }, { t: "NAS read-only indexer", s: "planned" }, { t: "Universal search service", s: "planned" },
  ] },
  { id: 4, name: "Phase 4 — Collaboration", theme: "Shared project workspaces", color: "#db2777", items: [
    { t: "Collaborator accounts & invites", s: "planned" }, { t: "Project-level access enforcement", s: "planned" }, { t: "Discussions & activity", s: "planned" },
  ] },
  { id: 5, name: "Phase 5 — Academic writing", theme: "Replace Word for manuscripts", color: "#ea580c", items: [
    { t: "ProseMirror/Tiptap editor", s: "planned" }, { t: "Yjs real-time co-editing", s: "planned" }, { t: "citeproc-js + CSL", s: "planned" }, { t: "Pandoc DOCX/PDF/LaTeX export", s: "planned" },
  ] },
  { id: 6, name: "Phase 6 — Local intelligence", theme: "Your GPU, your models", color: "#7c3aed", items: [
    { t: "Ollama / llama.cpp service", s: "planned" }, { t: "Semantic search (pgvector)", s: "planned" }, { t: "Email & project summaries", s: "planned" }, { t: "AI morning briefing", s: "planned" },
  ] },
  { id: 7, name: "Phase 7 — Conversational assistant", theme: "Hands-free, eyes-free", color: "#0891b2", items: [
    { t: "Piper speech synthesis", s: "planned" }, { t: "Streaming voice + interruption", s: "planned" }, { t: "Mobile commuting mode", s: "planned", note: "iOS background mic limits apply" },
  ] },
  { id: 8, name: "Phase 8 — Expansion", theme: "Automation & polish", color: "var(--slate)", items: [
    { t: "Blog publishing", s: "planned" }, { t: "Customizable widgets", s: "planned" }, { t: "Remote access (Cloudflare Tunnel)", s: "planned" }, { t: "Forgejo (optional)", s: "planned" },
  ] },
];

export const CHANGELOG: { version: string; date: string; items: string[] }[] = [
  { version: "0.1.0", date: "2026-11-27", items: [
    "Phase 1 prototype: dashboard, launcher, GTD, projects, academic writing, research, files, media",
    "Central command registry with local Whisper voice navigation and typed fallback",
    "Interactive ecosystem map, architecture and workflow diagrams",
    "FastAPI backend (state API, health checks, transcription)",
    "PDF design book, standalone HTML preview, GitHub Pages demo",
  ] },
];
