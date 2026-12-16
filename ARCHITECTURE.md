# Architecture

![System architecture](docs/diagrams/system-architecture.svg)

## Principles
1. **Separate concerns**: visual interface · launcher & registry · voice/command interface · application actions · core logic · independent modules · integration adapters · storage · local AI · collaboration.
2. **Modular monolith first.** One frontend bundle and one small backend process. Modules live in their own folders and talk through shared types and the command registry — no microservices until a module (e.g. project management) needs to stand alone.
3. **Replaceable adapters** for every outside system, each with a mock implementation.
4. **Clear source of truth** per information category (below). CQ OS stores references, not copies.
5. **Hosting ≠ access.** Where software runs (desktop, NAS, Pages) is independent from how you reach it (any browser).

## Three layers

![Layers](docs/diagrams/layers.svg)

| Layer | Contents | Code |
|---|---|---|
| 1 · Command center | Dashboard, launcher, search, voice, briefing, capture, settings | `frontend/src/apps/today`, `launcher`, `system`, `components/Shell.tsx` |
| 2 · Application ecosystem | Internal modules + independent apps at integration levels 1–6 | `frontend/src/apps/*`, `data/apps.ts` |
| 3 · Shared infrastructure | App registry, command registry, adapters, storage, search, speech, AI | `frontend/src/core/*`, `backend/app/*` |

## Runtime components

```mermaid
flowchart TB
  UI[React UI<br/>apps/* + components/*] --> OS[OS context<br/>core/os.tsx]
  OS --> CMD[Command registry<br/>core/commands.ts]
  OS --> VOICE[Voice engines<br/>core/voice.ts]
  CMD --> NAV[navigate / openApp / capture / search]
  REG[(App registry<br/>store: apps)] --> CMD
  UI --> STORE[Store<br/>core/store.ts]
  STORE --> LS[(localStorage)]
  STORE -. write-through .-> API
  VOICE -- audio --> API[FastAPI<br/>backend/app/main.py]
  API --> SQL[(SQLite documents)]
  API --> WH[faster-whisper]
  API --> HC[App health checks]
  UI --> AD[Adapters<br/>core/adapters.ts]
  AD -. mock today / live later .-> EXT[(Google · Microsoft Graph · Zotero · GitHub · NAS)]
```

### Command registry
`buildCommands(apps)` returns navigation commands (one per route), actions (back, capture, search, engage, waiting, briefing, review) and **one command per registered app**. The interpreter (`interpret(text, commands)`) normalizes text (wake words, fillers, punctuation), extracts arguments for pattern commands (“add task …”, “search for …”), strips verbs/determiners and scores phrases (exact, compact, containment, Levenshtein). It is deterministic, synchronous and has no dependencies — the same path serves voice, the palette and tests.

### Storage
Collections (`apps`, `tasks`, `projects`, …) are JSON documents. In the browser they persist in `localStorage`; when the backend is reachable they are hydrated from and written through to SQLite (`/api/state/{key}`). Each document has a revision (`GET /api/revs`), so open devices fetch only what changed. Task lists go through `POST /api/tasks/sync`, which merges task by task; see ADR-014. Moving to PostgreSQL only changes `backend/app/storage.py`.

### Voice pipeline
![Voice workflow](docs/workflows/wf-voice.svg)

MediaRecorder captures push-to-talk audio with simple voice-activity detection, posts it to `/api/voice/transcribe`, faster-whisper transcribes on GPU/CPU, the text goes through `interpret()`, the command runs, and the HUD shows mic status → recognized speech → interpreted command → result. See [VOICE_COMMANDS.md](VOICE_COMMANDS.md).

## Sources of truth

| Information | Source of truth | CQ OS keeps |
|---|---|---|
| Habits | Existing habit tracker | Read through adapter (mock now) |
| Finances | Existing financial dashboard | Link only |
| Email | Outlook / Gmail | Message ids, triage metadata |
| Calendar | Google / Outlook | Nothing copied; planned day and time live on the task (ADR-015) |
| References | Zotero | Item keys, collection names |
| Notes | Obsidian vault (Markdown files) | Index |
| Files | NAS / file system | Paths, tags, suggestions |
| Code | GitHub | Repo names |
| Tasks, projects, manuscripts, app registry | **CQ OS** | Full records |

## Hosting and access
| Component | Hosted on | Accessed from |
|---|---|---|
| CQ OS frontend + backend | Desktop (or NAS via Docker) | Any browser on LAN; remote via tunnel/VPN (Phase 8) |
| Local AI (Whisper now, Ollama/Piper later) | Desktop GPU | Through the backend only |
| Media & existing apps | NAS / existing hosts | Launcher links |
| Public demo | GitHub Pages | Anyone with the URL |

## Collaboration
![Collaboration](docs/diagrams/collaboration.svg)

See [COLLABORATION.md](COLLABORATION.md).

## Sitemap
![Sitemap](docs/diagrams/sitemap.svg)

## Security notes
- No secrets in the repo; adapters will read tokens from `.env` on the backend only.
- `/api/health/app` only checks `http(s)` URLs with a 3 s timeout.
- State keys are validated (`^[a-zA-Z][a-zA-Z0-9_-]{0,63}$`) and documents capped at 5 MB.
- The backend has no authentication yet — run it on a trusted LAN/localhost until Phase 4 adds accounts.
