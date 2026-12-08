import type { AppEntry, Category } from "../core/types";

// Default application registry. Everything here is editable in the Launcher UI
// and persisted locally — this file only seeds a fresh install.
// URLs are intentionally blank ("") for self-hosted apps whose address is not yet
// known; the launcher shows a "Configure" prompt for them.

export const DEFAULT_CATEGORIES: Category[] = [
  { id: "productivity", name: "Productivity", order: 0 },
  { id: "media", name: "Media", order: 1 },
  { id: "academic", name: "Academic & Research", order: 2 },
  { id: "communication", name: "Communication", order: 3 },
  { id: "infrastructure", name: "Infrastructure", order: 4 },
  { id: "publishing", name: "Publishing", order: 5 },
];

type Seed = Omit<AppEntry, "order" | "favorite" | "pinned" | "openIn" | "embed" | "healthCheck"> &
  Partial<Pick<AppEntry, "favorite" | "pinned" | "openIn" | "embed" | "healthCheck">>;

const seeds: Seed[] = [
  // Productivity
  { id: "habits", name: "Habit Tracker", description: "Your existing habit tracker web app.", url: "", route: "/habits", icon: "CheckCircle2", category: "productivity", aliases: ["habits", "habit tracker", "my habits"], integration: 2, lifecycle: "existing", favorite: true, pinned: true, embed: true },
  { id: "finance", name: "Financial Dashboard", description: "Your existing financial dashboard (not rebuilt — linked).", url: "", route: "/finances", icon: "Wallet", category: "productivity", aliases: ["finances", "financial dashboard", "money", "budget", "finance"], integration: 1, lifecycle: "existing", favorite: true, pinned: true },
  { id: "projects", name: "Projects", description: "CQ OS project management module.", url: "", route: "/projects", icon: "FolderKanban", category: "productivity", aliases: ["projects", "project management", "project board"], integration: 6, lifecycle: "phase1", favorite: true, pinned: true },
  { id: "tasks", name: "Tasks", description: "GTD next actions, waiting-for and someday lists.", url: "", route: "/tasks", icon: "ListChecks", category: "productivity", aliases: ["tasks", "to do", "todo", "next actions", "task list"], integration: 6, lifecycle: "phase1", pinned: true },
  { id: "calendar", name: "Calendar", description: "Residency schedule (New Innovations) and your Google Calendar.", url: "", route: "/calendar", icon: "CalendarDays", category: "productivity", aliases: ["calendar", "schedule", "agenda"], integration: 4, lifecycle: "phase1", pinned: true },

  // Media
  { id: "jellyfin", name: "Jellyfin", description: "NAS-hosted media server (movies, TV, music).", url: "", icon: "Clapperboard", category: "media", aliases: ["jellyfin", "movies", "tv", "media server", "jelly fin"], integration: 1, lifecycle: "existing", favorite: true, openIn: "new", healthCheck: true },
  { id: "manga", name: "Manga Reader", description: "Your existing manga reader(s). Add one entry per reader.", url: "", icon: "BookImage", category: "media", aliases: ["manga", "manga reader", "comics"], integration: 1, lifecycle: "existing", openIn: "new", healthCheck: true },
  { id: "ebooks", name: "Ebook Reader", description: "Your existing ebook reader.", url: "", icon: "BookOpen", category: "media", aliases: ["ebook", "ebooks", "book reader", "books", "e book reader"], integration: 1, lifecycle: "existing", openIn: "new", healthCheck: true },
  { id: "audiobooks", name: "Audiobooks", description: "Your personal audiobook web application.", url: "", icon: "Headphones", category: "media", aliases: ["audiobook", "audiobooks", "audiobook app", "audio books"], integration: 1, lifecycle: "existing", favorite: true, openIn: "new", healthCheck: true },

  // Academic
  { id: "zotero", name: "Zotero", description: "Reference library. Web library link; local API adapter planned.", url: "https://www.zotero.org/mylibrary", route: "/zotero", icon: "Library", category: "academic", aliases: ["zotero", "references", "citations", "reference library"], integration: 4, lifecycle: "external", favorite: true },
  { id: "obsidian", name: "Obsidian", description: "Markdown knowledge base. Opens the Obsidian desktop app.", url: "obsidian://open", route: "/knowledge", icon: "Gem", category: "academic", aliases: ["obsidian", "notes", "knowledge base", "vault"], integration: 4, lifecycle: "external" },
  { id: "writing", name: "Academic Writing", description: "Manuscript editor connected to research projects.", url: "", route: "/writing", icon: "PenLine", category: "academic", aliases: ["academic writing", "writing", "manuscript", "manuscripts", "editor"], integration: 6, lifecycle: "phase1", favorite: true },
  { id: "research", name: "Research Hub", description: "Research projects, literature reviews, datasets.", url: "", route: "/research", icon: "Microscope", category: "academic", aliases: ["research", "research hub", "my research"], integration: 6, lifecycle: "phase1" },
  { id: "articles", name: "Academic Articles", description: "PDF library of academic articles.", url: "", route: "/research?tab=articles", icon: "FileText", category: "academic", aliases: ["articles", "papers", "academic articles", "pdfs"], integration: 4, lifecycle: "phase1" },
  { id: "research-db", name: "Research Database", description: "Your existing anonymized patient research database.", url: "", icon: "Database", category: "academic", aliases: ["research database", "patient database", "database"], integration: 1, lifecycle: "existing", openIn: "new" },

  // Communication
  { id: "outlook", name: "Outlook", description: "Institutional Outlook (5 accounts).", url: "https://outlook.office.com/mail/", icon: "Mail", category: "communication", aliases: ["outlook", "work email", "outlook email"], integration: 1, lifecycle: "external", openIn: "new" },
  { id: "gmail", name: "Gmail", description: "Personal Gmail. CQ OS email view will replace this UI later.", url: "https://mail.google.com/", icon: "Inbox", category: "communication", aliases: ["gmail", "google mail", "personal email"], integration: 1, lifecycle: "external", openIn: "new" },
  { id: "whatsapp", name: "WhatsApp", description: "WhatsApp Web.", url: "https://web.whatsapp.com/", icon: "MessageCircle", category: "communication", aliases: ["whatsapp", "whats app", "messages", "chat"], integration: 1, lifecycle: "external", openIn: "new" },

  // Infrastructure
  { id: "nas", name: "NAS", description: "NAS admin interface.", url: "", route: "/files", icon: "HardDrive", category: "infrastructure", aliases: ["nas", "files", "file server", "storage"], integration: 1, lifecycle: "existing", openIn: "new", healthCheck: true },
  { id: "github", name: "GitHub", description: "Repositories, issues and activity.", url: "https://github.com/cjqu001", route: "/github", icon: "Github", category: "infrastructure", aliases: ["github", "git hub", "repositories", "code"], integration: 4, lifecycle: "external" },
  { id: "selfhosted", name: "Other Self-hosted", description: "Placeholder — duplicate this tile for each extra service.", url: "", icon: "Server", category: "infrastructure", aliases: ["self hosted", "services"], integration: 1, lifecycle: "existing", openIn: "new", healthCheck: true },

  // Publishing
  { id: "website", name: "Personal Website", description: "Your existing personal website.", url: "", icon: "Globe", category: "publishing", aliases: ["website", "personal website", "my site", "homepage"], integration: 1, lifecycle: "existing", openIn: "new" },
  { id: "blog", name: "Blog", description: "Your existing blog. Drafts tracked in CQ OS.", url: "", route: "/blog", icon: "Newspaper", category: "publishing", aliases: ["blog", "my blog", "posts"], integration: 1, lifecycle: "existing" },
];

export const DEFAULT_APPS: AppEntry[] = seeds.map((s, i) => ({
  favorite: false,
  pinned: false,
  openIn: "same",
  embed: false,
  healthCheck: false,
  ...s,
  order: i,
}));
