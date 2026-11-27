# CLAUDE.md — working on CQ OS

Guidance for Claude Code (or any developer) continuing this project. Claude Code is a **development tool only** — CQ OS must never need it (or any commercial AI) at runtime.

## Project in one paragraph
CQ OS is a self-hosted personal operating system: a React/Vite/TypeScript frontend (modular monolith) plus a small FastAPI backend. It connects independent apps through an **application registry** (launcher), exposes every action through one **command registry** (UI, keyboard, palette, voice, future agents), and reaches outside systems only through **integration adapters** (mock today, live later). Public demo: https://cjqu001.github.io/cqOS/ (GitHub Pages, synthetic data).

## Layout
```
frontend/src/
  core/        commands.ts (registry + interpreter), store.ts (persistence), voice.ts, backend.ts,
               os.tsx (context wiring), adapters.ts, search.ts, briefing.ts, types.ts, dates.ts
  apps/        one folder per module: today, launcher, gtd, projects, comms, knowledge,
               research, writing, files, media, system
  components/  Shell (sidebar/topbar/palette/HUD), ui primitives, diagrams (SVG), Icon
  data/        seed data (synthetic), default app registry, ecosystem, workflows, roadmap
  __tests__/   Vitest suites
backend/app/   main.py (routes), storage.py (SQLite docs), voice.py (faster-whisper)
scripts/       setup/start scripts, capture.mjs (docs), preview-book.mjs, voice_e2e.py
docs/          screenshots, diagrams, workflows, design-book, CQ-OS-Design-Book.pdf
```

## Commands
- `npm --prefix frontend run dev` — app on :5173 (proxies `/api` to :8000)
- `python -m uvicorn backend.app.main:app --port 8000` — backend
- `npm test` — Vitest + pytest · `cd frontend && npx tsc --noEmit -p . && npx eslint src`
- `npm run docs` — rebuild screenshots, SVG diagrams and the PDF design book (uses local Chrome)
- `python scripts/voice_e2e.py` — synthesize phrases with OS TTS → local Whisper → fixture used by tests

## Rules
1. **Integrate before rebuilding.** Never rebuild or modify the user’s existing apps (habit tracker, financial dashboard, audiobook app, readers, website, research DB). Link, embed or adapt.
2. **Label mock data.** Anything synthetic shows a `Mock` badge or `MockBanner`. Never present a mock integration as live.
3. **No mandatory paid services, no cloud AI at runtime.** Optional integrations are fine; core features must work offline.
4. **One action layer.** New features that users can trigger should be commands in `core/commands.ts` (or generated from the registry) so voice/keyboard/palette get them for free.
5. **Adapters, not SDKs.** Outside systems go through an adapter (`core/adapters.ts`); keep a mock implementation.
6. **Source of truth stays put.** Store references (ids, URLs, collection names), not copies of emails/files/references.
7. **Visual docs are deliverables.** When UI or architecture changes, update the data in `frontend/src/data/*` and run `npm run docs`; keep README/CHECKLIST/PROGRESS/CHANGELOG current.
8. **Dashboard order is fixed:** 1 Habits, 2 Work to do, 3 Important. The launcher must stay reachable without displacing them.
9. Don’t change repository visibility or Pages settings without the owner’s say-so.
10. Never commit secrets; `backend/data/` (SQLite) is git-ignored.

## Conventions
- TypeScript strict; small pure functions exported for tests (e.g. `rankForEngage`, `interpret`, `moveApp`).
- CSS: tokens in `styles/global.css`; no CSS framework. Dense 13px base for large monitors.
- HashRouter so the same build works on Pages, file:// and NAS sub-paths.
- Commit messages: imperative subject, body explains why.
