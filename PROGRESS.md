# Progress log

## 2026-12-07 — Infrastructure page

### Built
- `/infra`: Topology, By project, Inventory and Edit views over one `infra` document (`core/infra.ts` types + pure helpers, `data/infrastructure.ts` synthetic seed). Synced to the backend like other user collections.
- Commands: route phrases ("infrastructure", "my servers", "my networks", "homelab"…), "where do my projects run", "edit my infrastructure". Ecosystem map node under Shared Infrastructure.

### Decisions and limits
- Editing is JSON for now (validated); a form editor can come later.
- Live status only for a real inventory (mock off) with the backend running, and only for services that have an http(s) URL; otherwise the manual `status` shows.
- Screenshots and the design book not regenerated (capture entry `27-infrastructure` added).

### Tests
- Frontend 190/190 (10 new: 9 logic + 1 page), tsc and ESLint clean. Checked all four views in the browser.

## 2026-12-07 — Residency schedule (New Innovations)

### Built
- Calendar page: *Residency | Google*. Mock week view removed.
- `backend/app/residency.py`: iCal parser, archive merge (keeps aged-out weeks, drops cancellations), source-labelled imports before feed coverage. Routes under `/api/calendar/residency`.
- Feed connected on the owner's machine: 238 events from New Innovations (30 Nov 2026 – 31 May 2027).
- Backfill: the owner's New Innovations duty-hours log (grid export, 7 Dec 2026): 7 rotation blocks and 190 shifts, 29 Jun – 29 Nov 2026, 1,462 logged hours, labelled *New Innovations duty-hours log (export 7 Dec 2026)*. Each shift keeps its hours; months show *h logged*. Zero-hour "Off" days became all-day events. The log's 12 shifts from 30 Nov on were left to the live feed.
- The log replaced the earlier backfill (101 events from a 28 Sep copy of the schedule in Google Calendar) on every day it covers: it records what happened (e.g. PTO on 12–13 Oct where the copy still showed clinic). Imports can name older copies to replace (`supersedes`); the feed is never replaced. The archive before this import is backed up outside the repo.

### Gaps and decisions
- No gap remains: the schedule runs from 29 Jun 2026 (the log starts before 1 July, so the months list starts at the first event).
- The archive copies schedule events into `backend/data` (exception to rule 6): New Innovations deletes past weeks from the feed, so a reference alone can't show them.
- `vite.config.ts` proxy target can be overridden with `CQOS_API` (used to test against a second backend).
- Running backends need a restart to serve the new routes. Screenshots and the design book not regenerated.

### Tests
- Backend 18/18 (5 new), frontend 179/179 (5 new), tsc and ESLint clean. Checked in the browser against a second backend on the same database.

## 2026-12-07 — Handoff priorities 1–3 (minimal, keyboard-first)

### Built
- **Project board:** open tasks inline on each card (tick, edit, drag, rapid add); *Edit layout* for columns, top 3, card width, pin, fold and restore defaults (`e8802a2`).
- **Sidebar:** Today, Projects, Inbox, Knowledge, Apps by default; everything else under a folded *More*; edit mode to pin, hide, reorder and restore (`190039e`, `core/navLayout.ts`).
- **Ideas panel:** lightbulb / Alt+I / voice; autosaves, records page and time, search, edit, make task, delete with undo (`fa56a87`, `core/ideas.ts`). Modelled on the Habit Tracker's sticky dev note (the `cjqu001/habit-tracker` GitHub repo is empty; the code was found in a local copy).

### Decisions and limits
- Cards hide context, priority and energy (handoff); the project page and task editor keep context suggestions.
- "Edit layout" exists for the Projects board and the sidebar. The Today dashboard keeps its fixed order (CLAUDE.md rule 8), so it has no layout editor.
- Hidden sidebar pages stay reachable from search, shortcuts and voice; Today and Settings can't be hidden.
- Handoff items 4–5 (blog editor, Import-BlogMarkdown.ps1) are left to the blog session; item 6 (morning screenshot) is deferred.
- Screenshots and the design book were not regenerated (`npm run docs`).

### Tests
- Frontend 174/174, backend 13/13, tsc and ESLint clean. Each feature checked in the browser; test data removed afterwards.

## 2026-11-27 — Phase 1 milestone (v0.1.0)

**Environment found:** empty public repo `cjqu001/cqOS`; Windows 11 desktop with Node 24, Python 3.11 (FastAPI, uvicorn, faster-whisper preinstalled), Chrome, pandoc 3.10, Docker, `gh` authenticated, NVIDIA RTX 5070 Ti (CUDA runtime libs for CTranslate2 not installed → Whisper runs on CPU).

### Built
- Frontend modular monolith (React 18, Vite 5, TypeScript strict): 23 routes, shell with collapsible sidebar, top-bar dock, command palette, quick capture, voice HUD, context panel, mobile tab bar, light/dark themes.
- Dashboard with fixed priority order (habits → work → important) and 13 supporting widgets.
- Launcher with full CRUD, drag/keyboard reordering, favorites, pins, custom categories, icon picker, import/export, availability dots.
- GTD: inbox + clarify wizard, next actions by context, engage ranking (context/time/energy; deadlines vs suggested priority), waiting-for, scheduled, someday, reference, done, daily & weekly review.
- Projects: cards (default; quick editor with task checklist, search, import/export, archive, delete, custom order, named groups, minimal mode)/list/kanban/timeline/calendar/attention, project dashboard with linked manuscript, Zotero collection, repo, files, emails, activity, roles and collaborator preview.
- Academic writing prototype, research hub (PRISMA view), Zotero library (Vancouver/APA, cite into manuscript), knowledge base (Markdown, backlinks), files (suggestions, duplicates), email (triage, email→task), calendar (week/day/agenda, time-blocking), media, GitHub, blog.
- Command registry + deterministic interpreter; local Whisper voice via backend; browser fallback; typed fallback.
- FastAPI backend: SQLite JSON documents, app health checks, transcription, serves the built app.
- Visual docs: ecosystem mind map (+14 submaps), system/layers/collaboration/sitemap/roadmap diagrams, 11 workflows, 30+ screenshots, 26-page PDF design book — all generated from the running app.
- CI: backend + frontend tests, type check, lint, build; deploys the demo to GitHub Pages only when green.

### Test results
- Frontend: **99/99** Vitest tests (interpreter, 30 handoff/variation utterances, 24 real Whisper transcripts, logic, every route renders, task completion, add app via UI, capture via typed command).
- Backend: **6/6** pytest tests.
- ESLint clean; `tsc --noEmit` strict clean; production, demo and single-file builds succeed.
- Voice end-to-end (`scripts/voice_e2e.py`): **24/24** synthesized commands transcribed exactly and routed correctly; ~0.45 s/command on CPU after a 40 s first-run model download.
- Public demo: https://cjqu001.github.io/cqOS/ returns 200 and renders.

### Assumptions
- Self-hosted app URLs are unknown → blank placeholders (no guessing).
- “Five Outlook accounts” modelled as Clinic, University, Residency, Department, Journal (fictional labels; rename later).
- All people, projects, emails and files in the demo are fictional.
- The repository was already public, so GitHub Pages is used from the same repo (no visibility changes made).

### Blocked / needs you
- Live microphone test in your browser.
- URLs (and APIs if any) for the habit tracker, financial dashboard, Jellyfin, manga/ebook readers, audiobook app, NAS, website, blog, research DB.
- Google OAuth client (Calendar/Gmail); Microsoft Graph registration (Outlook; institutional consent may be needed).

## Next
1. Fill in launcher URLs (10 minutes, no code).
2. Habit tracker: ✅ live on the dashboard — read and log, by click or voice (2026-11-27); quick-add, weekday phrases and profile picker (2026-11-28). Next: live-microphone check of habit phrases.
3. Google Calendar + Gmail adapters (backend-held OAuth tokens).
4. GPU Whisper (`pip install nvidia-cublas-cu12 nvidia-cudnn-cu12==9.*`), try `small.en`.
5. Run at login / Docker compose on NAS; HTTPS via Cloudflare Tunnel or Tailscale for iPhone.
