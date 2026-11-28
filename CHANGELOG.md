# Changelog

All notable changes. Format: [Keep a Changelog](https://keepachangelog.com/); versions follow SemVer.

## [Unreleased]
### Added
- **Habit polish.** Day editor gains **+1 / +5 / +10** quick-add buttons for counted habits (adds to the day's total). Voice/palette understand “log 10 more pushups” (adds) and day phrases: weekdays (“log pushups 20 on Monday” = the most recent Monday), “the day before yesterday”, “3 days ago” (up to 6 days back). New **Settings → Integrations → Habit Tracker profile** (CQ / TQ / PX, blank = CQ); the dashboard switches at once and names a non-default profile in its footer. Tested against a copy of the tracker; the live NAS tracker was untouched.
- **Log habits from CQ OS.** Click a square on the dashboard or Habits page: checkbox habits cycle ✓ → missed → blank like the tracker's own grid; counted habits open a small editor (value · Missed · Clear). Voice/palette: “log pushups 10”, “mark multivitamins done”, “I did twenty glute squeezes yesterday”, “mark sprints missed”. Writes go through `POST /api/integrations/habits/day` to the tracker's own `/api/day`; the dashboard updates immediately and rolls back if the tracker refuses. Tested against a copy of the tracker and its database, never the live one.
- **Live Habit Tracker adapter (read-only).** Backend route `GET /api/integrations/habits?days=&profile=` reads the user's existing Habit Tracker (`/api/year/<y>`, GET only) using the URL from the launcher tile or `CQOS_HABITS_URL`. The dashboard's Habits panel and the Habits page show real daily totals, missed days and streaks with a `Live` badge; logging stays in the tracker. Falls back to labelled mock habits when the backend or tracker is unreachable (and always in the public demo). Nothing is copied into CQ OS storage.

## [0.1.0] — 2026-11-27 — Phase 1 prototype
### Added
- Today dashboard with fixed priorities (habits → work → important), favorites strip, briefing, calendar, email, projects, waiting-for, deadlines, GTD inbox, recent documents, research activity, finance shortcut.
- Customizable application launcher (add/edit/remove, categories, icons, favorites, pins, drag & keyboard reorder, import/export, availability indicators).
- Central command registry and deterministic interpreter shared by voice, `Ctrl K` palette, keyboard shortcuts and tests.
- Voice navigation with local faster-whisper (backend), browser and typed fallbacks; voice HUD and self-test.
- GTD inbox & clarify wizard, tasks (next actions, engage, waiting-for, deadlines, scheduled, someday, reference, done), daily & weekly reviews.
- Projects: list, kanban, timeline, calendar, needs-attention views; project dashboards; project-level roles and collaborator preview.
- Academic writing prototype, research hub, Zotero library, knowledge base, files & NAS, email, calendar, media, GitHub, blog, settings.
- Interactive ecosystem map; architecture, layers, collaboration, sitemap, roadmap and 11 workflow diagrams; 14 submaps.
- FastAPI backend: SQLite state API, app health checks, transcription, static hosting of the built app.
- PDF design book, standalone `CQ-OS-Preview.html`, GitHub Pages demo with CI.
- Documentation set (README, architecture, requirements, roadmap, checklist, decisions, …).
