# Architecture decision records

## ADR-001 Modular monolith, not microservices
**Decision:** One React frontend with per-module folders and one small FastAPI backend.
**Why:** One person maintains it; modules share types and the command registry; deployment is a single process. Modules (e.g. projects) can be split out later behind the same interfaces.

## ADR-002 React + Vite + TypeScript, plain CSS tokens
**Why:** Mature, free, fast builds, strong typing. No CSS framework — a small token file keeps the visual language consistent across app, diagrams and PDF, and avoids a utility-class dependency.

## ADR-003 HashRouter
**Why:** The same build works on GitHub Pages (sub-path `/cqOS/`), from `file://` (standalone HTML) and behind NAS reverse proxies without server rewrite rules.

## ADR-004 Frontend-first persistence; backend optional
**Decision:** Collections persist in `localStorage`; when the backend is reachable they hydrate from and write through to SQLite.
**Why:** The public demo must run with no backend; the local app must keep working when the backend is down; core functionality must not depend on external services.

## ADR-005 SQLite JSON documents now, PostgreSQL later
**Why:** Zero setup for Phase 1. The storage interface (`get/put/all_docs`) isolates the change to one module when multi-user collaboration (Phase 4) and pgvector (Phase 6) need PostgreSQL.

## ADR-006 Deterministic command interpreter instead of an LLM
**Decision:** Voice/text → normalize → patterns → verb/determiner stripping → phrase scoring (exact, compact, containment, Levenshtein).
**Why:** Navigation must work offline, instantly and predictably, with no model. The same registry will later be exposed as tools to a local LLM (Phase 6–7).

## ADR-007 faster-whisper for speech recognition
**Evaluated:** whisper.cpp (MIT), Vosk (Apache-2.0), faster-whisper (MIT), browser Web Speech API.
**Decision:** faster-whisper in the Python backend, `base.en` default.
**Why:** Already installed on the target desktop; MIT code and MIT Whisper weights; GPU (CUDA) or CPU int8; excellent accuracy for short commands (24/24 in testing, ~0.45 s on CPU). whisper.cpp is a good alternative for a non-Python deployment; Vosk is lighter but less accurate on app names. The Web Speech API is kept only as a clearly labelled fallback because Chrome/Safari may process audio on vendor servers.

## ADR-008 Push-to-talk, not always-listening
**Why:** Mobile browsers cannot listen continuously in the background; push-to-talk is reliable on desktop and iOS, avoids accidental triggers, and keeps privacy obvious. Wake-word support can come with a native/desktop helper later.

## ADR-009 Adapters with mock implementations
**Why:** Credentials (Google OAuth, Microsoft Graph, Zotero keys) aren’t available yet and some need institutional approval. Mock adapters let the whole UI be built and demonstrated now; each is labelled “Mock” so nothing is mistaken for a live connection.

## ADR-010 Licences
| Component | Licence |
|---|---|
| React, React Router, Vite, Vitest, TypeScript | MIT / Apache-2.0 |
| lucide-react icons | ISC |
| FastAPI, Starlette, Uvicorn, httpx | MIT / BSD-3 |
| SQLite | Public domain |
| faster-whisper, CTranslate2 | MIT |
| OpenAI Whisper model weights (`base.en`) | MIT |
| playwright-core (docs tooling only) | Apache-2.0 |
| Planned: ProseMirror, Tiptap core, Yjs, Citation.js | MIT |
| Planned: citeproc-js | CPAL-1.0 / AGPL-3.0 (self-hosting OK; review before redistribution) |
| Planned: Pandoc | GPL-2.0+ (separate process) |
| Planned: Ollama | MIT (check each model’s own licence, e.g. Llama/Gemma terms) |
| Planned: Piper TTS | MIT (voices vary — check each voice’s licence) |

## ADR-011 Public demo on GitHub Pages from the same repository
**Why:** The repository is public, so Pages is free. A dedicated workflow builds the demo in `demo` mode (synthetic data, no backend) and deploys only when tests pass, so the permanent URL always shows the last good build. No second repository needed.

## ADR-012 Visual documentation generated from the running app
**Why:** Diagrams are React components fed by the same data files as the app; `scripts/capture.mjs` screenshots the real UI and exports SVGs with resolved colours, then prints the PDF with local Chrome. One source of truth keeps the app, demo, README and PDF consistent.

## ADR-013 Don’t guess URLs of self-hosted apps
**Why:** The handoff says not to assume names or URLs. Self-hosted tiles ship with blank URLs and a visible “Set URL” prompt; public services use their standard addresses.

## ADR-014 Tasks sync one by one, newest edit wins
**Why:** A phone and a desktop edit the same list, sometimes offline. Saving the whole list would let the last device erase the other's work. Each task carries `updatedAt` (content) and `rankedAt` (position), so a reorder and an edit don't fight. A device sends only what it changed, and deletions are recorded for a year (`<key>__gone`) so an old device can't bring a task back. The backend merges in one transaction and treats times in the future as now. Full CRDTs were rejected: more machinery than one person's list needs.

## ADR-015 Tasks know nothing about Google
**Why:** Google Calendar is used now and will be replaced. Tasks store a plain local day, time, time zone and an iCalendar repeat rule, which any calendar understands. Calendars sit behind `CalendarSource` (`core/calendar.ts`); replacing Google means adding a source, not changing tasks. When live sync is built, the link between a task and a Google event (event id, sync token) belongs in the backend beside the credentials, never on the task. CQ OS stays the source of truth for tasks, and the calendar for its own events.

## ADR-016 The shared schedule is a generated page, not a shared calendar
**Why:** Google can't share a calendar that was added by link, which is how New Innovations gets into Google. Handing out the New Innovations link would give away every shift and workplace, and can't be taken back person by person. So CQ OS publishes its own page with only off / working / nights per day. It lives in its own private GitHub repository with a public Pages site: always reachable, free, no open port on the home computer, and no public history of past schedules. Where New Innovations is unclear, the page says "working" or "not posted yet" and never promises a day off.

## ADR-017 ChatGPT is an optional client, behind one MCP server
**Why:** CQ OS must never need a commercial AI, so ChatGPT gets no special place: a separate process (`mcp_server/`) offers tools over the same HTTP APIs the app uses, and removing it changes nothing. One server with modules means one connection and one sign-in, with permissions per module. It has its own small OAuth server because ChatGPT requires OAuth and the alternatives are another service to run or an outside account. The process holding the internet-facing port has no direct access to any database.
