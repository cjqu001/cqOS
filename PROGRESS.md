# Progress log

## 2026-12-23 — ChatGPT integration: live check

- The running backend was started on 16 Dec, before `if_rev` existed, and would have ignored it. `/api/health` now reports `if_rev`; the MCP server refuses project changes without it, and `check` says so. Backend restarted, container rebuilt.
- All 19 reading tools ran against the real CQ OS and Habit Tracker. Changing tools were tested on temporary data only.
- OpenAI's pages rechecked: Plus, phone use and Voice with a custom server are still not documented.
- ChatGPT's requests never reached the server on Funnel port 10000. It now has its own Tailscale device on port 443: `https://cqos.<tailnet>.ts.net`. Password set.
- Left for the owner: adding it in ChatGPT.

## 2026-12-22 — ChatGPT integration (MCP server)

### Built
- `mcp_server/`: module framework, OAuth sign-in, `tasks`, `habits` and `dashboard` modules, Docker setup. Docs: `CHATGPT_INTEGRATION.md`, `MCP_MODULES.md`.
- Backend: optional `if_rev` on `PUT /api/state/{key}`, so a project edit can't overwrite another device's.

### Decisions and limits
- Talks to CQ OS and the Habit Tracker only through their HTTP APIs. SQLite files are not shared with the container: WAL files break across a Docker mount.
- Tailscale Funnel is the default tunnel because Cloudflare Tunnel needs a domain.
- The earlier ChatGPT handoff was not found in the repository or past sessions; the tasks module follows the summary in the newer one.
- OpenAI doesn't document custom MCP on Plus, or in Voice. Not connected to a real ChatGPT account yet.
- The Habit Tracker can't change a target or unit after creation, so neither can ChatGPT.

### Tests
- MCP 47/47 (also in the Docker image, and against a copy of the real Habit Tracker code), backend 63/63.

## 2026-12-16 (later) — Books: one list by name, better covers

### Built
- `apps/books/Books.tsx`: one *All books* list (NAS included) under Favorites, cover size slider, folding sections. `core/books.ts`: Name A–Z sort, `coverSizes`, `isNasFolderLink`, collection tags removed, command `act:nas-books` (`/books?source=nas`).
- `backend/app/book_covers.py` `plain_page`: first pages that are text, blank or landscape are not used as covers; the app draws a title cover instead.
- `.shell` in `global.css` has a fixed row, so only `.content` scrolls; `Shell.tsx` resets it on each page change. `scripts/capture.mjs` lifts this for full-page screenshots.

### Decisions and limits
- A book's collection is still stored and can be edited and searched; it is only no longer shown as a section, filter or column.
- Cover size and folded sections are kept per browser, like the view and sort, because they depend on the screen.
- Only books at the top of the NAS folder are listed; books inside sub-folders open through the folder icon.
- Screenshots and the design book are not rebuilt: Chrome could not be started from the development session (EACCES).

### Tests
- Frontend 349/349, backend 62/62, tsc and ESLint clean. Checked in the browser with the real library (147 books) at 1600 and 375px wide.

## 2026-12-16 — Quieter task lists, project buttons in the top bar

### Built
- `components/TopbarActions.tsx`: any page can put its own buttons beside search. Projects uses it.
- "…" and Tab-to-Details in `TaskRow`, a Details line in `TaskComposer`, More removed from the Tasks sidebar, commands `act:someday` and `act:reference`.

### Decisions and limits
- On the Projects page the general top-bar Tasks button is hidden, because the page's own Tasks button sits in the same bar. Alt+D still works.
- Rapid-log cards on the Projects page still preview details under a task.

### Tests
- Frontend 342/342 (4 new), tsc and ESLint clean. Checked in the browser at 1600, 1100 and 375px wide.

## 2026-12-15 (later) — Days-off page for friends

### Built
- `backend/app/share.py` + `share_page.html`: schedule → one status per day → one self-contained page. `GET/PUT /api/share/schedule`, preview at `/api/share/schedule/page`. Panel `apps/comms/ShareDaysOff.tsx`, command `act:share-days-off`. Design in DECISIONS ADR-016.

### Decisions and limits
- Only the computer running CQ OS can turn sharing on or off; the phone can preview and send the link.
- Anyone who has the link can open the page; it asks search engines not to list it.
- It updates every 30 minutes at most, only while the computer is on. After a week without an update the page says so.

### Tests
- Backend 61/61 (8 new), frontend 338/338 (2 new). Checked against the real schedule through May 31, 2027, and at iPhone size in light and dark.

## 2026-12-15 — Phone, task capture, calendar foundations

### Built
- Phone layout and tab bar, add sheet, Upcoming view, task planning fields, quick-add parser, repeats, Add to Google Calendar link, PWA files (details in CHANGELOG).
- Per-task sync with revisions and deletion records (`backend/app/tasksync.py`, `core/taskMerge.ts`, `core/backend.ts`); design in DECISIONS ADR-014 and ADR-015.

### Decisions and limits
- Google's events are not shown inside CQ OS yet, and nothing is written to Google automatically. That needs the owner's own OAuth client.
- No phone notifications.
- HTTPS for the phone: `tailscale serve --bg --https=8443 http://127.0.0.1:8000` (tailnet only; off with `tailscale serve --https=8443 off`). It serves `frontend/dist`, so run `npm --prefix frontend run build` after frontend changes. Checked with an emulated iPhone: service worker active, microphone available, list opens with the connection cut.
- The dev server's proxy hid the caller's address, so mail routes answered other devices on the network. Fixed (`changeOrigin: false` in `vite.config.ts`); no mail account was connected at the time.
- Not checked on a real iPhone; checked at 390×844 in a desktop browser.
- When two devices edit the same task, the newest edit of that task wins as a whole.

### Tests
- Frontend 336/336, backend 53/53, tsc and ESLint clean. In the browser: two devices at once, offline edits on both and reconnect, the built app opened with the backend stopped, Undo, dark mode, 27 pages scanned for sideways overflow.

## 2026-12-09 (later) — Fewer pages: System Map, one Research page, shorter sidebar

### Built
- App Launcher and Home Dashboard merged: `/launcher` shows the tile dashboard (`AppsPage.tsx`), `?manage=1` the old launcher tools; `/home` redirects.
- `/system` System Map (`core/systemGraph.ts`, `apps/system/SystemMap.tsx`): node graph joining registry apps (by category) and the infra inventory (service → machine → network). Infrastructure, Architecture and Ecosystem are tabs on it (`components/RouteTabs.tsx`); Research Hub, Writing and Zotero likewise under *Research*.
- `settings.pageLinks` (page → registry app): the owner's Knowledge Base now opens their FM Clinical Reference site. Set in the owner's settings, not in the repo.
- Sidebar defaults: Inbox, Tasks, Media, Files & NAS, Finances and the tabbed pages hidden (`DEFAULT_HIDDEN`); pages and data kept.
- Roadmap page, `data/roadmap.ts`, its SVG, screenshot and design-book page removed.
- App Launcher is the start page (`/` redirects, Today at `/today`); Projects | Tasks tabs; Knowledge Base embeds the owner's reference site through `/api/embed/<id>/` (`backend/app/embed.py`) on its own (no tabs: the site has its own calculators). The FM Clinical Reference app was marked embed in the owner's registry (backup in `backend/data`).
- Built-in calculators (`apps/clinical`, `/calculators`, 31 formulas and their tests) deleted: the owner's reference site has its own, shown in the Knowledge Base.
- Reading List column on the Projects rapid log (`apps/projects/ReadingPanel.tsx`; `readingPanelItems`, `setRead`, `newReadingItem` in `core/readingList.ts`, shared with the Reading List page).

### Decisions and limits
- Pages the owner said could go are hidden, not deleted (except Roadmap), so links, voice and the design book keep working; deleting their code is a later, separate change.
- The graph layout is computed once per view; dragged positions aren't saved.
- Screenshots and the design book not regenerated (`30-system-map` capture entry added).

### Tests
- Frontend 231/231 (systemGraph 4 new, reading panel 3 new; sidebar and go-home tests updated), backend 25/25 (4 new: embed paths, headers, unknown app), tsc and ESLint clean. Checked the sidebar, App Launcher view/manage, Knowledge Base link, System Map (select a node), Research tabs and the Reading List column (tick, undo) in the browser.

## 2026-12-09 — Clinical calculators, rapid-log Projects, Chrome reading list, Home Dashboard

### Built
- `/calculators`: 31 calculators (`apps/clinical/registry.ts`, `Calculators.tsx`), Mizk-style index and forms; one command per calculator.
- Projects: `ProjectLog.tsx`, the new default view (Bullet Journal rapid-log look).
- `/reading`: `backend/app/chrome_reading.py` reads Chrome's Reading List from the local profile (14 entries found in the owner's signed-in profile); `core/readingList.ts` merges it; auto-sync on backend connect and every 20 min.
- `/home` Home Dashboard (`apps/launcher/HomeDashboard.tsx`, `dashboard.ts`): registry apps with a link as grouped tiles with live status. The 12 links from the owner's NAS Homepage dashboard not already in the registry were added to it (new *Clinical* and *Bookmarks* categories); the NAS tile now opens DSM. State backed up first (`backend/data`, not in git).

### Decisions and limits
- Calculators use US units (mg/dL); unit switches only for weight and height. ASCVD (PCE) left out for now: too many coefficients to add without a second check.
- Chrome import works only where the backend runs on the same machine as Chrome (it reads the profile folder). The running backend needs a restart to serve the new route.
- A Dashy start page was tried on the NAS and dropped in favour of the page inside CQ OS. Homepage was removed from the NAS (its config folder is kept).
- Screenshots and the design book not regenerated.

### Tests
- Frontend 224/224 (34 new: calculators, reading merge, rapid log, home dashboard), backend 21/21 (3 new: LevelDB log + deletes, account keys, missing Chrome). tsc and ESLint clean. Checked calculators, Reading List (live import) and Projects in the browser against a second backend on the same database.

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
6. Someday: rework the Ideas and Capture boxes. Their top-bar buttons are hidden (`SHOW_TOPBAR_CAPTURE` in `Shell.tsx`); Alt+I / Alt+N still open them.
