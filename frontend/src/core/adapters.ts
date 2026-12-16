// Integration adapter contract. Every outside system is reached through an
// adapter with the same shape so mock and live implementations are swappable
// and the rest of CQ OS never imports a vendor SDK directly.

export type AdapterMode = "mock" | "link" | "live";

export interface Adapter<T> {
  id: string;
  /** Returns records from the source of truth (never copied permanently). */
  list(): Promise<T[]>;
  /** Optional health check for the dashboard availability indicator. */
  status?(): Promise<"connected" | "unavailable" | "unconfigured">;
}

export interface AdapterInfo {
  id: string;
  name: string;
  icon: string;
  mode: AdapterMode;
  phase: number;
  live: string; // how the live implementation will work
}

export const ADAPTERS: AdapterInfo[] = [
  { id: "habits", name: "Habit Tracker", icon: "CheckCircle2", mode: "live", phase: 2, live: "REST adapter via the CQ OS backend: reads /api/year, logs through /api/day (dashboard clicks + voice). Public demo stays mock." },
  { id: "new-innovations", name: "New Innovations (residency schedule)", icon: "Stethoscope", mode: "live", phase: 2, live: "Backend reads the iCalendar feed (address kept server-side only) and archives every week it sees, labelled by source, so weeks that leave the feed stay visible." },
  { id: "finance", name: "Financial Dashboard", icon: "Wallet", mode: "link", phase: 2, live: "Link only by design; optional read-only summary endpoint." },
  { id: "google-calendar", name: "Google Calendar", icon: "CalendarDays", mode: "mock", phase: 2, live: "Tasks have an Add to Google Calendar link today. Live events: Google Calendar API (OAuth, your own client ID) or CalDAV/Radicale." },
  { id: "gmail", name: "Gmail", icon: "Inbox", mode: "live", phase: 2, live: "Backend reads the inbox over IMAP with a Google app password (kept server-side only): list, open, mark read, archive. Sample mail until connected." },
  { id: "outlook", name: "Outlook × 5 (mail)", icon: "Mail", mode: "live", phase: 2, live: "Microsoft Graph per account via device-code sign-in with your own Entra app ID; tokens kept server-side. Institutional tenants may need IT consent." },
  { id: "zotero", name: "Zotero", icon: "Library", mode: "mock", phase: 3, live: "Zotero desktop local API (localhost:23119) or Web API key." },
  { id: "obsidian", name: "Obsidian vault", icon: "Gem", mode: "mock", phase: 3, live: "Read Markdown files directly from the vault folder on disk/NAS." },
  { id: "nas", name: "NAS files", icon: "HardDrive", mode: "mock", phase: 3, live: "Read-only indexer over SMB/NFS mount or WebDAV." },
  { id: "github", name: "GitHub", icon: "Github", mode: "mock", phase: 2, live: "GitHub REST API with a fine-grained read-only token." },
  { id: "jellyfin", name: "Jellyfin", icon: "Clapperboard", mode: "link", phase: 8, live: "Jellyfin REST API for ‘continue watching’." },
  { id: "whisper", name: "Local speech (faster-whisper)", icon: "Mic", mode: "live", phase: 1, live: "Runs in the CQ OS backend on your GPU/CPU." },
  { id: "ollama", name: "Local LLM (Ollama)", icon: "Brain", mode: "mock", phase: 6, live: "Ollama HTTP API on localhost:11434." },
];
