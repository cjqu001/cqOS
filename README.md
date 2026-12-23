<div align="center">

# CQ OS

**A self-hosted, open-source, voice-controlled personal operating system** connecting productivity, finance, media, academic research, collaborative writing and local AI.

### [▶ Launch Live Demo](https://cjqu001.github.io/cqOS/)

[Standalone single-file preview](https://cjqu001.github.io/cqOS/CQ-OS-Preview.html) · [PDF design book](https://cjqu001.github.io/cqOS/docs/CQ-OS-Design-Book.pdf) · [Ecosystem map](docs/diagrams/ecosystem-mindmap.svg) · [Architecture](ARCHITECTURE.md)

*The demo runs entirely in your browser with fictional data — nothing to install, no account, no access to anyone’s files.*

</div>

![CQ OS dashboard](docs/screenshots/01-dashboard.png)

---

## What is CQ OS?

CQ OS is one calm command center for a busy clinical, academic and personal life. Instead of one giant app, it is a **dashboard and launcher that connects the apps you already use** — a habit tracker, a financial dashboard, Jellyfin, manga and ebook readers, an audiobook app, a website and blog, Zotero, Obsidian, Outlook and Gmail — and adds what is missing: GTD task management, project workspaces, a research hub, an academic writing tool and **voice navigation that runs on your own hardware**.

**Guiding principle: integrate before rebuilding.** Existing apps stay where they are; CQ OS links to them, embeds them, or talks to them through replaceable adapters.

| | |
|---|---|
| 🏠 **Self-hosted** | Runs on your desktop or NAS. Free, open-source dependencies. No subscriptions or paid APIs. |
| 🎙️ **Voice-controlled** | Push-to-talk → local Whisper speech recognition → central command registry. No cloud AI needed. |
| ✅ **Getting Things Done** | Universal inbox, clarify wizard, next actions, waiting-for, someday/maybe, daily & weekly reviews. |
| 📁 **Projects as containers** | Tasks, emails, Zotero references, manuscripts, files and repos referenced from one project dashboard. |
| 👥 **Collaboration by project** | Co-authors see only the projects they’re invited to — never your personal dashboard. |
| 🧩 **Modular** | Modular monolith with an application registry, a command registry and integration adapters. |
| 🗺️ **Infrastructure map** | Networks, machines, self-hosted services and where each project runs, on one page (`/infra`). |
| 📚 **Reading list** | Chrome's Reading List imported automatically from the local Chrome profile (`/reading`). |
| 🧭 **App launcher** | Every linked service from the app registry as compact tiles with live up/down status (`/launcher`); *Edit* to manage them. |
| 🕸️ **System map** | One node graph of apps, machines, networks and services, with Infrastructure, Architecture and Ecosystem as tabs (`/system`). |

## Dashboard priorities

The Today screen always shows, in this order:

1. **Habits** — live from your existing habit tracker; log by clicking a square or by voice (mock in the public demo)
2. **Work that needs to be done** — next actions, deadlines, work commitments
3. **Important things** — decisions, reminders, goals

The application launcher is always one click away (top bar dock, favorites strip, `Ctrl K`, or voice) without pushing those three down.

## Screens

| Launcher | Project workspace | Academic writing |
|---|---|---|
| ![Launcher](docs/screenshots/02-launcher.png) | ![Project](docs/screenshots/10-project-research.png) | ![Writing](docs/screenshots/12-academic-writing.png) |
| **GTD inbox (clarify)** | **Voice assistant** | **Ecosystem map** |
| ![Inbox](docs/screenshots/04-gtd-inbox.png) | ![Voice](docs/screenshots/26-voice-command-result.png) | ![Map](docs/screenshots/20-ecosystem-map.png) |
| **Research hub** | **Files & NAS** | **Mobile** |
| ![Research](docs/screenshots/13-research-hub.png) | ![Files](docs/screenshots/15-files.png) | <img src="docs/screenshots/m06-tasks.png" width="180" alt="Tasks on a phone"> |

All screenshots: [`docs/screenshots/`](docs/screenshots/). Every screenshot is the real application with synthetic data.

## Ecosystem

![Ecosystem mind map](docs/diagrams/ecosystem-mindmap.svg)

Legend (used in every diagram, the app, the demo and the PDF): **blue** existing app · **teal** Phase 1 (built) · **purple, dashed** future development · **orange** external service · **grey** shared infrastructure. Detailed submaps: [`docs/diagrams/submap-*.svg`](docs/diagrams/) · full inventory: [ECOSYSTEM.md](ECOSYSTEM.md).

## Architecture

![System architecture](docs/diagrams/system-architecture.svg)

```mermaid
flowchart LR
  subgraph Access["Access (any browser)"]
    D[Desktop] --- L[Laptop] --- P[iPhone] --- T[iPad]
  end
  subgraph Host["Hosted on desktop / NAS"]
    FE[CQ OS frontend<br/>React + Vite + TS] --> BE[FastAPI backend]
    BE --> DB[(SQLite → PostgreSQL)]
    BE --> W[faster-whisper<br/>local speech]
    BE -.planned.-> O[Ollama / Piper]
    FE --> REG[App registry] --> CMD[Command registry]
  end
  subgraph NAS["Independent apps (unchanged)"]
    J[Jellyfin]
    H[Habit tracker]
    F[Finance dashboard]
    A[Audiobooks]
  end
  subgraph Ext["External (via adapters)"]
    G[Gmail / Google Cal]
    M[Outlook ×5]
    Z[Zotero]
    GH[GitHub]
  end
  Access --> FE
  FE -. launcher links .-> NAS
  BE -. adapters .-> Ext
```

More: [ARCHITECTURE.md](ARCHITECTURE.md) · [layers](docs/diagrams/layers.svg) · [collaboration](docs/diagrams/collaboration.svg) · [sitemap](docs/diagrams/sitemap.svg) · [workflows](docs/workflows/).

## Current status — v0.1.0 (Phase 1)

| Area | Status |
|---|---|
| Dashboard, launcher, navigation, command palette | ✅ Working (persists locally; backend write-through) |
| Voice navigation | ✅ Working — local faster-whisper; 24/24 synthesized handoff commands transcribed and routed. Live-microphone check on your hardware still to do. |
| GTD inbox, tasks, engage, daily/weekly review | ✅ Working |
| Phone: tasks, quick add with dates, Upcoming, multi-device sync | ✅ Working; offline opening and microphone over HTTPS (`tailscale serve`) |
| Project management (list, kanban, timeline, calendar, detail) | ✅ Working prototype (fictional data) |
| Collaboration (project-level access, collaborator preview) | 🟡 Concept + data model; accounts in Phase 4 |
| Academic writing | 🟡 Prototype (sections, comments, versions, citations, Markdown export) |
| Email, calendar, Zotero, Obsidian, GitHub, files | 🟠 **Mock integrations** — clearly labelled in the UI |
| Backend (FastAPI + SQLite, health checks, transcription) | ✅ Working |
| Habit tracker | ✅ Live adapter (dashboard + Habits page): read, log, quick-add, mark missed, clear — by click or voice; profile picker in Settings |
| Tests | ✅ 336 frontend + 53 backend tests, run in CI |

Details: [CHECKLIST.md](CHECKLIST.md) · [PROGRESS.md](PROGRESS.md) · [ROADMAP.md](ROADMAP.md) · [INTEGRATIONS.md](INTEGRATIONS.md)

## Existing application inventory

| Application | Where it lives | How CQ OS connects today |
|---|---|---|
| Habit tracker | Your existing web app | Launcher link + embed; dashboard priority 1 reads and logs through its own API via the backend |
| Financial dashboard | Your existing web app | Link only — never rebuilt |
| Personal audiobook app | NAS | Launcher + voice |
| Jellyfin | NAS | Launcher + voice + availability indicator |
| Manga reader(s), ebook reader | NAS | Launcher + voice |
| Personal website, blog | Existing hosting | Launcher + draft tracking |
| Anonymized patient research DB | Existing | Link only |
| Outlook ×5, Gmail, WhatsApp | External | Launcher links; mock unified inbox |
| Zotero, Obsidian, GitHub | External / local | Launcher; mock adapters |

URLs for your self-hosted apps are **not guessed** — they’re blank placeholders you fill in once in the Launcher (no code changes). See [APPLICATION_REGISTRY.md](APPLICATION_REGISTRY.md).

## Install & launch (local)

Requirements: **Node.js 20+**, **Python 3.11+**. Optional: an NVIDIA GPU for faster speech recognition.

```powershell
git clone https://github.com/cjqu001/cqOS.git
cd cqOS
.\scripts\setup.ps1        # installs frontend + backend dependencies (add -Voice for local Whisper)
.\scripts\start.ps1        # backend on :8000 + app on http://localhost:5173 (also on your LAN; -LocalOnly to keep it to this PC)
```

`start.ps1` is safe to run twice (it skips servers that are already up and just opens the browser). For a one-click **desktop shortcut**, point it at `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File <repo>\scripts\start.ps1` with icon `scripts\cqos.ico`. The app has no login, so only allow LAN access on networks you trust and never port-forward it.

**Start at sign-in:** `.\scripts\start.ps1 -InstallAutostart` adds a Startup-folder shortcut that starts the backend and app (minimized, no browser tab) every time you sign in to Windows; `-RemoveAutostart` takes it away. The backend also serves your local pages (`/api/local/<name>/`), so those links work from sign-in too.

macOS/Linux: `./scripts/setup.sh` then `./scripts/start.sh`.

Production-style (one process serving the built app on your LAN): `npm run build` then `python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000` and open `http://<desktop-ip>:8000`.

Without the backend the app still works fully, storing data in the browser.

## Testing

```powershell
npm test                          # frontend (Vitest) + backend (pytest)
cd frontend; npx tsc --noEmit -p .; npx eslint src
python scripts/voice_e2e.py       # end-to-end speech test (needs backend + faster-whisper)
npm run docs                      # regenerate screenshots, diagrams and the PDF design book
```

## Voice command examples

Press the **Voice** button (or `Alt M`), speak, and pause. Or type the same words into `Ctrl K`.

| Say | Does |
|---|---|
| “Open my email” / “Show my calendar” / “Show my tasks” | Navigate |
| “Open Jellyfin” / “Open my audiobook app” / “Open my manga reader” | Open your self-hosted apps |
| “Open my financial dashboard” / “Open my habit tracker” | Open existing apps |
| “Start my weekly review” / “Show the ecosystem map” | Navigate |
| “Add task call the lab about the results” / “Remind me to …” | Capture to GTD inbox |
| “What should I work on next?” / “What am I waiting on?” | Engage / waiting-for views |
| “Log pushups 10” / “Mark multivitamins done” / “Mark sprints missed yesterday” | Log a habit in your Habit Tracker |
| “Log 10 more pushups” / “Log pullups 4 on Monday” | Add to today’s total · log an earlier day this week |
| “Search for telehealth” | Universal search |
| “Go back” / “Go home” | Navigation |

Any app you add in the launcher is instantly voice-addressable (“open *name*” or any alias). Full list: [VOICE_COMMANDS.md](VOICE_COMMANDS.md).

## Roadmap

Phase 1 Foundation ✅ → 2 Daily organization → 3 Knowledge & research → 4 Collaboration → 5 Academic writing → 6 Local intelligence → 7 Conversational assistant → 8 Expansion. See [ROADMAP.md](ROADMAP.md).

## Documentation

| Document | Contents |
|---|---|
| [CQ-OS-Design-Book.pdf](docs/CQ-OS-Design-Book.pdf) | Visual design book for technical and non-technical collaborators |
| [REQUIREMENTS.md](REQUIREMENTS.md) | Requirements and how each is met |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layers, modules, data flow, hosting vs access |
| [ECOSYSTEM.md](ECOSYSTEM.md) | Every existing and proposed application |
| [INTEGRATIONS.md](INTEGRATIONS.md) | Adapter contract, mock vs live, per-service plan |
| [CHATGPT_INTEGRATION.md](CHATGPT_INTEGRATION.md) · [MCP_MODULES.md](MCP_MODULES.md) | Tasks and habits in ChatGPT: setup, safety, adding modules |
| [APPLICATION_REGISTRY.md](APPLICATION_REGISTRY.md) | Launcher data model and how to add apps |
| [PROJECT_MANAGEMENT.md](PROJECT_MANAGEMENT.md) | Project module, views, data model |
| [ACADEMIC_WRITING.md](ACADEMIC_WRITING.md) | Writing app design and technology evaluation |
| [COLLABORATION.md](COLLABORATION.md) | Shared workspaces and access model |
| [VOICE_COMMANDS.md](VOICE_COMMANDS.md) | Voice pipeline, engines, commands, iOS limits |
| [ACCESSIBILITY.md](ACCESSIBILITY.md) | Current and planned accessibility |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Tokens, components, diagram language |
| [DECISIONS.md](DECISIONS.md) | Architecture decision records |
| [ROADMAP.md](ROADMAP.md) · [CHECKLIST.md](CHECKLIST.md) · [PROGRESS.md](PROGRESS.md) · [CHANGELOG.md](CHANGELOG.md) | Planning and status |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: small focused PRs, tests and type checks green, mock integrations labelled as mock, no mandatory paid services.

## License

[MIT](LICENSE). All runtime dependencies are open source; see [DECISIONS.md](DECISIONS.md#adr-010-licences) for licence notes on models and speech engines.
