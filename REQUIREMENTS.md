# Requirements

Source: the CQ OS master development handoff. Status: ✅ met · 🟡 partially / prototype · 🟠 mock · ⏳ planned · ⛔ blocked (needs input).

## Non-negotiable requirements

| Requirement | Status | How |
|---|---|---|
| Self-hosted on desktop and/or NAS | ✅ | FastAPI serves the built app; runs on Windows/macOS/Linux; Docker-ready layout |
| Free, open-source runtime dependencies | ✅ | React, Vite, FastAPI, SQLite, faster-whisper, lucide (ISC). See [DECISIONS.md](DECISIONS.md#adr-010-licences) |
| No mandatory subscriptions / paid APIs / freemium | ✅ | None used |
| No commercial AI provider at runtime | ✅ | Voice uses local Whisper; briefing is rule-based; Ollama planned |
| Internet integrations acceptable; core works offline | ✅ | App works with no network; external services are optional adapters |
| Local AI inference on own hardware (eventually) | 🟡 | Speech recognition already local; LLM in Phase 6 |
| Desktop, laptop, iPhone, iPad | ✅ | Responsive layout, mobile tab bar, push-to-talk; iOS limits documented |
| Modular, maintainable architecture | ✅ | Modular monolith: registry, command registry, adapters, per-app folders |
| Single GitHub repository | ✅ | github.com/cjqu001/cqOS |
| Existing apps stay in their own repos/hosting | ✅ | Linked via launcher; never modified |
| Functional voice navigation in Phase 1 | ✅ | Local Whisper + interpreter; 24/24 synthesized commands verified; live mic to verify on your hardware |
| Comprehensive visual documentation | ✅ | PDF design book, SVG diagrams, workflows, screenshots |
| Public interactive demonstration | ✅ | https://cjqu001.github.io/cqOS/ |
| User-configurable dashboard app links | ✅ | Launcher add/edit/remove/reorder, persisted |

## Phase 1 functional requirements

| Area | Requirement | Status |
|---|---|---|
| Dashboard | Priority order habits → work → important | ✅ |
| Dashboard | Launcher immediately accessible without displacing priorities | ✅ top-bar dock, favorites strip, Ctrl K, voice |
| Dashboard | Briefing, calendar, email, projects, waiting-for, deadlines, inbox, recent docs, research, finance shortcut, search, capture, voice | ✅ (data mock where noted) |
| Launcher | Name, description, URL, icon, category, favorite, order, aliases, integration type, open-in, embed, availability | ✅ |
| Launcher | Add, remove, rename, change URL/icon, reorder, categorize, favorite, pin, search — no code changes | ✅ |
| Launcher | Persist settings locally | ✅ localStorage (+ SQLite via backend) |
| Launcher | Apps automatically become voice commands | ✅ |
| Navigation | Routes for all 22 sections listed in the handoff | ✅ |
| GTD | Capture, clarify, organize, reflect, engage | ✅ |
| GTD | Habits separate from tasks | ✅ |
| GTD | Deadlines distinct from suggested priority | ✅ |
| Projects | Fields, views (list, kanban, timeline, calendar, attention, completed) | ✅ prototype |
| Projects | Collaboration data model from the beginning | ✅ `Collaborator.access[projectId]` |
| Academic writing | Convincing interface linked to research projects | ✅ prototype |
| Voice | Persistent mic, status, recognized text, interpreted command, result, text fallback | ✅ |
| Voice | Centralized command registry for visual, voice, keyboard and future agents | ✅ |
| Files | Inbox, project files, reference, articles, personal/work/financial, archive, recent, tags, search, duplicates, suggestions — sample data only | ✅ |
| Accessibility | Semantic elements, keyboard navigation, labels, predictable navigation | ✅ |

## Integrations

| Integration | Status |
|---|---|
| Habit tracker | 🟠 mock / ⛔ needs URL or API |
| Financial dashboard | ✅ link (URL needed) |
| Google Calendar, Gmail | 🟠 mock · ⏳ Phase 2 |
| Outlook × 5 | 🟠 mock · ⛔ institutional consent likely |
| Zotero, Obsidian, NAS | 🟠 mock · ⏳ Phase 3 |
| GitHub | 🟠 mock · ⏳ Phase 2 |
| Jellyfin, readers, audiobook app | ✅ launcher links (URLs needed) |
