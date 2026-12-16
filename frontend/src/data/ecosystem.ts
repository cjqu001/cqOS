// Single source of truth for the ecosystem mind map. Used by the in-app map,
// the demo, and (via screenshots) the PDF design book and README.
import type { Lifecycle } from "../core/types";

export interface EcoNode {
  name: string;
  lc: Lifecycle;
  desc: string;
  to?: string; // internal route for the demo
}

export interface EcoBranch {
  id: string;
  name: string;
  icon: string;
  to?: string;
  nodes: EcoNode[];
}

export const ECOSYSTEM: EcoBranch[] = [
  { id: "productivity", name: "Productivity", icon: "CheckCircle2", to: "/tasks", nodes: [
    { name: "Habit Tracker", lc: "existing", desc: "Your existing web app. Dashboard priority 1; linked, embedded and read live through the backend API adapter.", to: "/habits" },
    { name: "GTD Inbox & Tasks", lc: "phase1", desc: "Capture → clarify → organize → reflect → engage.", to: "/inbox" },
    { name: "Calendar", lc: "phase1", desc: "Residency schedule from New Innovations (archived, source-labelled) and your Google Calendar, embedded.", to: "/calendar" },
    { name: "Daily & Weekly Review", lc: "phase1", desc: "Guided reviews with live counts.", to: "/review" },
    { name: "Quick Capture", lc: "phase1", desc: "Alt+N, voice “add task …”, palette." },
    { name: "Notebook digitization", lc: "future", desc: "Photo → OCR → inbox item (Phase 3)." },
  ] },
  { id: "finance", name: "Finance", icon: "Wallet", to: "/finances", nodes: [
    { name: "Financial Dashboard", lc: "existing", desc: "Your existing app — linked, never rebuilt.", to: "/finances" },
    { name: "Summary widget", lc: "future", desc: "Optional read-only summary once the dashboard exposes an API." },
    { name: "Tax & documents", lc: "future", desc: "Financial documents organized in Files." },
  ] },
  { id: "media", name: "Media", icon: "Clapperboard", to: "/media", nodes: [
    { name: "Jellyfin", lc: "existing", desc: "NAS media server.", to: "/media" },
    { name: "Manga readers", lc: "existing", desc: "Existing reader(s).", to: "/media" },
    { name: "Ebook reader", lc: "existing", desc: "Existing reader.", to: "/media" },
    { name: "Audiobook app", lc: "existing", desc: "Your personal audiobook web app.", to: "/media" },
    { name: "Other NAS media", lc: "existing", desc: "Add any service as a launcher tile." },
  ] },
  { id: "communication", name: "Communication", icon: "Mail", to: "/email", nodes: [
    { name: "Outlook × 5", lc: "external", desc: "Institutional accounts via Microsoft Graph (Phase 2).", to: "/email" },
    { name: "Gmail", lc: "external", desc: "Gmail API; CQ OS UI to replace Gmail web later.", to: "/email" },
    { name: "WhatsApp", lc: "external", desc: "Link to WhatsApp Web; no official personal API." },
    { name: "Unified email view", lc: "phase1", desc: "Prioritized overview, email → task.", to: "/email" },
    { name: "Email summaries", lc: "future", desc: "Local LLM summarization (Phase 6)." },
  ] },
  { id: "research", name: "Academic Research", icon: "Microscope", to: "/research", nodes: [
    { name: "Zotero", lc: "external", desc: "Reference library; local or web API adapter.", to: "/zotero" },
    { name: "Research Hub", lc: "phase1", desc: "Projects, literature, datasets.", to: "/research" },
    { name: "Article PDFs", lc: "phase1", desc: "Indexed PDF library.", to: "/research?tab=articles" },
    { name: "Patient research DB", lc: "existing", desc: "Existing anonymized database — linked only." },
    { name: "Literature reviews", lc: "phase1", desc: "PRISMA-style screening overview.", to: "/research?tab=review" },
    { name: "AI research analysis", lc: "future", desc: "Local models over your library (Phase 6)." },
  ] },
  { id: "writing", name: "Academic Writing", icon: "PenLine", to: "/writing", nodes: [
    { name: "Manuscript editor", lc: "phase1", desc: "IMRaD sections, comments, versions, Markdown export.", to: "/writing" },
    { name: "Citations (CSL)", lc: "future", desc: "citeproc-js + Zotero (Phase 5)." },
    { name: "Real-time co-editing", lc: "future", desc: "ProseMirror/Tiptap + Yjs (Phase 5)." },
    { name: "Pandoc export", lc: "future", desc: "DOCX, PDF, LaTeX." },
    { name: "Journal templates", lc: "future", desc: "Formatting + submission packages." },
  ] },
  { id: "projects", name: "Project Management", icon: "FolderKanban", to: "/projects", nodes: [
    { name: "Projects module", lc: "phase1", desc: "Rapid-log board (default), cards, list, kanban, timeline, calendar.", to: "/projects" },
    { name: "Project dashboards", lc: "phase1", desc: "Outcome, next action, milestones, links.", to: "/projects/p1" },
    { name: "Shared workspaces", lc: "phase1", desc: "Concept + data model; accounts in Phase 4.", to: "/projects/p1" },
    { name: "Independent app", lc: "future", desc: "Can be split out as its own web app." },
  ] },
  { id: "knowledge", name: "Knowledge", icon: "Gem", to: "/knowledge", nodes: [
    { name: "Obsidian", lc: "external", desc: "Vault stays plain Markdown on disk.", to: "/knowledge" },
    { name: "Markdown notes", lc: "phase1", desc: "Notes, backlinks, tags.", to: "/knowledge" },
    { name: "Universal search", lc: "phase1", desc: "Ctrl+K across everything." },
    { name: "Reading list", lc: "phase1", desc: "Chrome's Reading List, imported from the local profile.", to: "/reading" },
    { name: "Semantic search", lc: "future", desc: "Local embeddings (Phase 6)." },
  ] },
  { id: "files", name: "Files & NAS", icon: "HardDrive", to: "/files", nodes: [
    { name: "NAS", lc: "existing", desc: "Existing storage + services.", to: "/files" },
    { name: "App launcher", lc: "phase1", desc: "Every linked service as tiles with live status; Edit to manage them.", to: "/launcher" },
    { name: "File inbox & tags", lc: "phase1", desc: "Sample index, suggestions, duplicates.", to: "/files" },
    { name: "NAS indexer", lc: "future", desc: "Read-only index (Phase 3)." },
    { name: "Paperless-ngx", lc: "future", desc: "Optional document OCR/management." },
    { name: "Syncthing", lc: "future", desc: "Optional device sync." },
  ] },
  { id: "publishing", name: "Publishing", icon: "Newspaper", to: "/blog", nodes: [
    { name: "Personal website", lc: "existing", desc: "Existing site — linked." },
    { name: "Blog", lc: "existing", desc: "Existing blog — drafts tracked.", to: "/blog" },
    { name: "Draft workflow", lc: "phase1", desc: "Idea → draft → review → published.", to: "/blog" },
    { name: "Publish pipeline", lc: "future", desc: "API or static-site push (Phase 8)." },
  ] },
  { id: "dev", name: "Software Dev", icon: "Github", to: "/github", nodes: [
    { name: "GitHub", lc: "external", desc: "Repos, issues, activity.", to: "/github" },
    { name: "CQ OS repo", lc: "phase1", desc: "This project + GitHub Pages demo." },
    { name: "Forgejo", lc: "future", desc: "Optional self-hosted Git." },
  ] },
  { id: "ai", name: "Local AI", icon: "Brain", to: "/voice", nodes: [
    { name: "Voice navigation", lc: "phase1", desc: "Local Whisper → command registry.", to: "/voice" },
    { name: "faster-whisper", lc: "infrastructure", desc: "Speech recognition on your GPU/CPU (MIT)." },
    { name: "Rule-based briefing", lc: "phase1", desc: "Morning briefing from local data.", to: "/today" },
    { name: "Ollama / llama.cpp", lc: "future", desc: "Local LLM inference (Phase 6)." },
    { name: "Piper TTS", lc: "future", desc: "Local speech synthesis (Phase 7)." },
    { name: "MCP tools", lc: "future", desc: "Expose the command registry to agents." },
  ] },
  { id: "collab", name: "Collaboration", icon: "Users", to: "/projects/p1", nodes: [
    { name: "Project-level access", lc: "phase1", desc: "Owner/editor/commenter/viewer per project.", to: "/projects/p1" },
    { name: "Comments", lc: "phase1", desc: "Manuscript comments (local).", to: "/writing" },
    { name: "Collaborator portal", lc: "future", desc: "Separate login, shared projects only (Phase 4)." },
    { name: "Invitations", lc: "future", desc: "Email invites with expiring links." },
  ] },
  { id: "infra", name: "Shared Infrastructure", icon: "Server", to: "/architecture", nodes: [
    { name: "App registry", lc: "phase1", desc: "Launcher data; drives voice commands.", to: "/launcher" },
    { name: "Command registry", lc: "phase1", desc: "One action layer for UI, keys, voice, agents.", to: "/voice" },
    { name: "Infrastructure map", lc: "phase1", desc: "Networks, machines, self-hosted services and where each project runs.", to: "/infra" },
    { name: "FastAPI backend", lc: "phase1", desc: "State API, health checks, transcription." },
    { name: "SQLite → PostgreSQL", lc: "infrastructure", desc: "SQLite now; Postgres + pgvector later." },
    { name: "Integration adapters", lc: "phase1", desc: "Replaceable mock/live connectors.", to: "/settings?tab=integrations" },
    { name: "Docker / Podman", lc: "infrastructure", desc: "Container deployment on desktop/NAS." },
    { name: "Cloudflare", lc: "external", desc: "Optional tunnel/DNS for remote access." },
  ] },
];
