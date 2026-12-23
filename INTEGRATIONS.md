# Integrations

Every outside system is reached through an **adapter** with the same shape, so mock and live implementations are interchangeable and the rest of CQ OS never imports a vendor SDK.

```ts
// frontend/src/core/adapters.ts
export interface Adapter<T> {
  id: string;
  list(): Promise<T[]>;                                   // read from the source of truth
  status?(): Promise<"connected" | "unavailable" | "unconfigured">;
}
```

Live adapters that need credentials will run in the **backend** (tokens in `.env`, never in the browser). The UI shows a `Mock` badge or banner wherever data is synthetic.

## Integration levels
| Level | Meaning | Example |
|---|---|---|
| 1 Link | Launcher tile opens the app | Jellyfin, WhatsApp |
| 2 Embedded | App shown inside CQ OS (iframe) if it allows framing | Habit tracker (option) |
| 3 API widget | Live summary widget | Habit completions, finance summary |
| 4 Search & data | Indexed and searchable | Zotero, Obsidian, email |
| 5 Voice actions | Voice commands beyond “open” | “mark meditate done” |
| 6 Full workflow | Two-way, part of CQ OS workflows | Tasks, projects, manuscripts |

Every registered app already gets the voice command “open …” regardless of level.

## Inventory

| Adapter | Today | Live implementation | Phase | Needs from you |
|---|---|---|---|---|
| Habit tracker | ✅ Live: read (`GET /api/integrations/habits` → tracker `GET /api/year/<y>`) and log (`POST /api/integrations/habits/day` → tracker `POST /api/day`, validated: one habit, one day, value / missed / clear); mock in the public demo | Quick-add sums onto the day and writes through `/api/day`; profile chosen in Settings → Integrations | 2 | — (URL comes from the launcher tile, or `CQOS_HABITS_URL`) |
| Financial dashboard | 🔵 Link | Optional read-only summary endpoint | 2 | App URL |
| Google Calendar | 🟠 Events mocked; 🔵 *Add to Google Calendar* link on tasks | Calendar API (OAuth, your own Google Cloud client) or CalDAV/Radicale | 2 | Create OAuth client (free) |
| Days-off page (GitHub Pages) | ✅ Optional, off by default: publishes off/working/nights per day | Private repository `days-off`, updated through the GitHub CLI’s sign-in | — | Press *Create public link* |
| Gmail | 🟠 Mock | Gmail API (OAuth) · IMAP fallback | 2 | Same OAuth client |
| Outlook × 5 | 🟠 Mock | Microsoft Graph per account (mail + calendar) | 2 | App registration; **institutional tenants may require IT admin consent** |
| WhatsApp | 🔵 Link | No official personal API — link to WhatsApp Web | — | — |
| Zotero | 🟠 Mock | Zotero desktop local API (`localhost:23119`) or Web API key | 3 | Zotero 7 running / API key |
| Obsidian | 🟠 Mock | Read vault Markdown directly from disk/NAS | 3 | Vault path |
| NAS files | 🟠 Mock (sample index) | Read-only indexer over SMB/NFS/WebDAV | 3 | Share path + read-only account |
| GitHub | 🟠 Mock | REST API, fine-grained read-only token | 2 | Token |
| Jellyfin | 🔵 Link + health check | Jellyfin REST API for “continue watching” | 8 | URL + API key |
| Research DB | 🔵 Link | Aggregate counts via read-only endpoint | 3 | URL |
| Local speech | ✅ Live | faster-whisper in backend | 1 | — |
| Local LLM | ⏳ | Ollama HTTP API (`localhost:11434`) | 6 | Install Ollama + model |
| Speech synthesis | 🟡 OS voices | Piper (MIT) in backend | 7 | — |
| ChatGPT (MCP) | 🔵 Built, not connected yet | One server for tasks, projects, habits and a daily briefing: [CHATGPT_INTEGRATION.md](CHATGPT_INTEGRATION.md), [MCP_MODULES.md](MCP_MODULES.md) | 6–7 | Connection password + tunnel |

## Availability indicators
With the backend running, tiles that have **Availability indicator** enabled show a green/red dot. The backend fetches the URL (http/https only, 3 s timeout) — the browser can’t check other origins itself.

## Embedding
Many apps send `X-Frame-Options: DENY` or a CSP that forbids framing; then the embed stays blank and the panel explains how to switch back to opening in a tab.

## Adding a new adapter
1. Add an entry to `ADAPTERS` in `core/adapters.ts` (mode `mock`).
2. Implement `Adapter<T>` with synthetic data in `data/seed.ts`; label UI with `SourceBadge`/`MockBanner`.
3. For live data add a backend route (`backend/app/…`) that holds credentials and returns normalized records; switch the frontend adapter to call it.
4. Update this file, `ECOSYSTEM`, and run `npm run docs`.
