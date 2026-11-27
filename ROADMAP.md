# Roadmap

![Roadmap](docs/diagrams/roadmap.svg)

Legend: ✅ completed · 🟡 in progress · ⏳ planned · ⛔ blocked (needs your input). Source data: [`frontend/src/data/roadmap.ts`](frontend/src/data/roadmap.ts) (also shown in the app under **Roadmap**).

## Existing applications (integrate, don’t rebuild)
✅ Habit tracker · ✅ Financial dashboard · ✅ Audiobook app · ✅ Jellyfin & readers · ✅ Website & blog · ✅ Research database

## Phase 1 — Foundation & visualization (v0.1.0)
✅ Dashboard (habits → work → important) · ✅ Customizable launcher · ✅ Existing-app shortcuts · ✅ GTD · ✅ Tasks · ✅ Project management prototype · ✅ Academic writing prototype · ✅ Functional voice navigation (local Whisper) · ✅ Mock integrations · ✅ Visual documentation & PDF design book · ✅ Interactive HTML demo · ✅ GitHub repo · ✅ Public demo publishing · 🟡 Live-microphone verification on your hardware

## Phase 2 — Daily organization
✅ Habit tracker integration (read + log, incl. voice) · ⛔ Financial dashboard link (needs URL) · ⏳ Google Calendar · ⛔ Outlook calendars (institutional consent) · ⏳ Gmail · ⛔ Outlook email · ⏳ Functional project management (subtasks, recurring reviews) · ⏳ Daily/weekly reviews with history · ⏳ Registry improvements (health history, import from browser bookmarks)

## Phase 3 — Knowledge & research
⏳ Obsidian vault · ⏳ Zotero local/web API · ⏳ Academic PDF index · ⏳ Research database counts · ⏳ NAS read-only indexer · ⏳ File organization (opt-in) · ⏳ Universal search service · ⏳ Project-associated research information

## Phase 4 — Collaborative project management
⏳ Shared workspaces · ⏳ Collaborator invitations · ⏳ Project-level access enforcement · ⏳ Task assignment · ⏳ Discussions · ⏳ Shared documents · ⏳ Activity history

## Phase 5 — Academic writing
⏳ ProseMirror/Tiptap editor · ⏳ Zotero citations + CSL bibliography · ⏳ Manuscript templates · ⏳ Comments & track changes · ⏳ Version history · ⏳ Yjs collaborative editing · ⏳ DOCX/PDF/LaTeX export (Pandoc) · ⏳ Journal workflows

## Phase 6 — Local intelligence
⏳ Ollama/llama.cpp · ⏳ Semantic search (pgvector or local embeddings) · ⏳ Document retrieval · ⏳ Email summarization · ⏳ AI-assisted organization · ⏳ Project intelligence · ⏳ AI morning briefing · ⏳ Research assistance

## Phase 7 — Conversational assistant
⏳ Piper speech synthesis · ⏳ Natural-language actions over the command registry · ⏳ Conversational memory · ⏳ Streaming voice + interruption · ⏳ Mobile voice / commuting mode · ⏳ Spoken daily reviews · ⏳ Cross-application actions with confirmation

## Phase 8 — Expansion
⏳ Advanced GitHub · ⏳ Blog publishing · ⏳ Automation · ⏳ Remote access (Cloudflare Tunnel / Tailscale) · ⏳ Advanced accessibility · ⏳ Customizable widgets · ⏳ More NAS apps · ⏳ Forgejo (optional)

## Recommended next milestone
**“Real data for the top of the dashboard”**: enter your app URLs in the launcher; connect the habit tracker (embed → API); Google Calendar + Gmail via your own OAuth client; GPU Whisper; run CQ OS on the desktop at login. See [PROGRESS.md](PROGRESS.md#next).
