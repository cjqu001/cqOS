# Master development checklist

Updated continuously. An item is ticked only when it has been built **and** verified. Notes say how.

## Phase 1 — initial milestone
- [x] Inspect existing project files — new empty repo `cjqu001/cqOS`; no prior work to preserve
- [x] Preserve previous work — existing apps untouched; only links/placeholders
- [x] Initialize Git repository
- [x] Establish modular architecture — registry, command registry, adapters, per-module folders ([ARCHITECTURE.md](ARCHITECTURE.md))
- [x] Create consistent design system ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md))
- [x] Build polished main dashboard
- [x] Implement dashboard priority order — UI test asserts Habits → Work → Important
- [x] Build persistent sidebar (collapsible; mobile drawer + tab bar)
- [x] Build customizable application launcher
- [x] Implement persistent launcher settings — localStorage + backend SQLite; UI test adds an app
- [x] Add existing application placeholders (blank URLs, “Set URL” prompts)
- [x] Implement application categories (+ custom categories, rename)
- [x] Implement favorites and reordering (drag & drop and Alt+arrows; unit-tested `moveApp`)
- [x] Create all major application routes — 23 routes; UI test renders each
- [x] Create realistic synthetic data
- [x] Create habit tracker integration placeholder (mock adapter + embed option)
- [x] Create financial dashboard shortcut
- [x] Create media application shortcuts
- [x] Implement task completion — UI test
- [x] Implement project management views (list, kanban, timeline, calendar, attention, detail)
- [x] Create collaborative workspace mockup (roles per project + preview as collaborator)
- [x] Create academic writing mockup (working prototype)
- [x] Implement GTD capture and organization (clarify wizard)
- [x] Implement daily and weekly review views
- [x] Implement functional local voice navigation — faster-whisper; 24/24 synthesized commands transcribed & routed
- [ ] Verify voice with a live microphone on your hardware — **needs you** (pipeline verified without a mic)
- [x] Build centralized command registry
- [x] Connect launcher to voice commands — unit test adds an app and opens it by voice phrase
- [x] Create integration adapter interfaces (`core/adapters.ts`)
- [x] Create mock integrations (labelled “Mock” in UI)
- [x] Build file organization interface (sample data; no real file system access)
- [x] Create application settings
- [x] Create responsive desktop and mobile layouts — screenshots at 1920×1080 and 390×844
- [x] Create complete ecosystem mind map (interactive + SVG)
- [x] Create detailed application submaps (14 SVGs)
- [x] Create architecture diagrams (system, layers, sitemap)
- [x] Create collaboration diagrams
- [x] Create GTD workflow diagrams
- [x] Create voice workflow diagrams (+ 9 other workflows)
- [x] Create visual development roadmap
- [x] Generate dashboard screenshots (desktop, mobile, dark)
- [x] Generate comprehensive PDF design book — checked page renders for clipping
- [x] Build interactive HTML demonstration (hosted + standalone single file)
- [x] Build interactive ecosystem map
- [x] Create comprehensive repository documentation
- [x] Run automated tests — 99 frontend + 6 backend passing
- [x] Run linting and type checks — ESLint clean, `tsc` strict clean
- [x] Verify production build (local, demo, single-file)
- [x] Fix discovered errors
- [x] Create logical Git commits
- [x] Prepare GitHub repository
- [x] Configure automatic demonstration publishing (GitHub Actions → Pages; deploy only after green tests)
- [x] Configure repository About section (description + 12 topics)
- [x] Set actual Website link — https://cjqu001.github.io/cqOS/
- [x] Verify public demonstration accessibility — HTTP 200 and rendered in a browser

## Phase 2 — next
- [ ] Enter real URLs for self-hosted apps (you)
- [x] Habit tracker embed → API adapter (read-only)
- [x] Habit tracker write-back (log from dashboard / voice)
- [ ] Google OAuth client → Calendar + Gmail adapters
- [ ] Microsoft Graph app registration (check institutional policy)
- [ ] GPU Whisper (CUDA runtime wheels)
- [ ] Run backend at login / Docker compose on NAS
- [ ] Subtasks; recurring project reviews
