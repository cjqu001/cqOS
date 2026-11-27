# Ecosystem

![Ecosystem mind map](docs/diagrams/ecosystem-mindmap.svg)

Interactive version: **Ecosystem Map** in the app or [the live demo](https://cjqu001.github.io/cqOS/#/map) — click a branch to focus it, click an app for details and to jump to its screen. Source data: [`frontend/src/data/ecosystem.ts`](frontend/src/data/ecosystem.ts) (one file drives the app, the demo, the SVGs and the PDF).

**Legend:** 🔵 Existing app · 🟢 Phase 1 (built) · 🟣 Future development (dashed) · 🟠 External service · ⚪ Shared infrastructure

| Branch | Applications | Submap |
|---|---|---|
| Productivity | 🔵 Habit Tracker · 🟢 GTD Inbox & Tasks · 🟢 Unified Calendar · 🟢 Daily & Weekly Review · 🟢 Quick Capture · 🟣 Notebook digitization | [svg](docs/diagrams/submap-productivity.svg) |
| Finance | 🔵 Financial Dashboard · 🟣 Summary widget · 🟣 Tax & documents | [svg](docs/diagrams/submap-finance.svg) |
| Media | 🔵 Jellyfin · 🔵 Manga readers · 🔵 Ebook reader · 🔵 Audiobook app · 🔵 Other NAS media | [svg](docs/diagrams/submap-media.svg) |
| Communication | 🟠 Outlook × 5 · 🟠 Gmail · 🟠 WhatsApp · 🟢 Unified email view · 🟣 Email summaries | [svg](docs/diagrams/submap-communication.svg) |
| Academic research | 🟠 Zotero · 🟢 Research Hub · 🟢 Article PDFs · 🔵 Patient research DB · 🟢 Literature reviews · 🟣 AI research analysis | [svg](docs/diagrams/submap-research.svg) |
| Academic writing | 🟢 Manuscript editor · 🟣 Citations (CSL) · 🟣 Real-time co-editing · 🟣 Pandoc export · 🟣 Journal templates | [svg](docs/diagrams/submap-writing.svg) |
| Project management | 🟢 Projects module · 🟢 Project dashboards · 🟢 Shared workspaces (concept) · 🟣 Independent app | [svg](docs/diagrams/submap-projects.svg) |
| Knowledge | 🟠 Obsidian · 🟢 Markdown notes · 🟢 Universal search · 🟣 Semantic search | [svg](docs/diagrams/submap-knowledge.svg) |
| Files & NAS | 🔵 NAS · 🟢 File inbox & tags · 🟣 NAS indexer · 🟣 Paperless-ngx · 🟣 Syncthing | [svg](docs/diagrams/submap-files.svg) |
| Publishing | 🔵 Personal website · 🔵 Blog · 🟢 Draft workflow · 🟣 Publish pipeline | [svg](docs/diagrams/submap-publishing.svg) |
| Software development | 🟠 GitHub · 🟢 CQ OS repo · 🟣 Forgejo | [svg](docs/diagrams/submap-dev.svg) |
| Local AI | 🟢 Voice navigation · ⚪ faster-whisper · 🟢 Rule-based briefing · 🟣 Ollama / llama.cpp · 🟣 Piper TTS · 🟣 MCP tools | [svg](docs/diagrams/submap-ai.svg) |
| Collaboration | 🟢 Project-level access · 🟢 Comments · 🟣 Collaborator portal · 🟣 Invitations | [svg](docs/diagrams/submap-collab.svg) |
| Shared infrastructure | 🟢 App registry · 🟢 Command registry · 🟢 FastAPI backend · ⚪ SQLite → PostgreSQL · 🟢 Integration adapters · ⚪ Docker/Podman · 🟠 Cloudflare | [svg](docs/diagrams/submap-infra.svg) |

Names of self-hosted software you haven’t identified (e.g. which manga reader) are deliberately generic — rename the tiles in the launcher.
