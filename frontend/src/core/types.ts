// Shared data model for CQ OS.
// Every record that comes from an outside system carries a `source` so the UI can
// say plainly whether it is live, mock (synthetic) or user-entered.

export type Source = "user" | "mock" | "live";

/** Integration levels from the handoff, 1 (link) → 6 (full workflow). */
export type IntegrationLevel = 1 | 2 | 3 | 4 | 5 | 6;
export const INTEGRATION_LABELS: Record<IntegrationLevel, string> = {
  1: "Link",
  2: "Embedded",
  3: "API widget",
  4: "Search & data",
  5: "Voice actions",
  6: "Full workflow",
};

/** Where an application stands in the ecosystem (drives legends everywhere). */
export type Lifecycle = "existing" | "phase1" | "future" | "external" | "infrastructure";
export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  existing: "Existing app",
  phase1: "Phase 1 (built)",
  future: "Future development",
  external: "External service",
  infrastructure: "Shared infrastructure",
};

export interface AppEntry {
  id: string;
  name: string;
  description: string;
  /** Absolute URL of an independently hosted app, or "" when not yet configured. */
  url: string;
  /** Internal CQ OS route (e.g. "/projects") for built-in modules. */
  route?: string;
  icon: string; // lucide icon name, emoji, or image URL
  category: string;
  favorite: boolean;
  pinned: boolean;
  order: number;
  aliases: string[];
  integration: IntegrationLevel;
  lifecycle: Lifecycle;
  openIn: "same" | "new";
  embed: boolean;
  healthCheck: boolean;
}

export interface Category {
  id: string;
  name: string;
  order: number;
}

export interface Habit {
  id: string;
  name: string;
  icon: string;
  /** ISO date → done */
  log: Record<string, boolean>;
  targetPerWeek: number;
  source: Source;
  /** Live Habit Tracker extras (absent for mock/local habits). */
  values?: Record<string, number>;
  missed?: Record<string, boolean>;
  unit?: string;
  color?: string;
  inputType?: string;
  trackerId?: number;
}

export type TaskStatus = "inbox" | "next" | "waiting" | "scheduled" | "someday" | "reference" | "done" | "trash";
export type Energy = "low" | "medium" | "high";

export interface Task {
  id: string;
  title: string;
  notes?: string;
  status: TaskStatus;
  context?: string; // @computer, @calls, @office, @home, @errands
  energy?: Energy;
  minutes?: number;
  /** A hard deadline (real external consequence). */
  due?: string;
  /** Suggested priority 1 (highest) – 3; never confused with a deadline. */
  priority?: 1 | 2 | 3;
  important?: boolean;
  decision?: boolean;
  projectId?: string;
  waitingOn?: string;
  deferUntil?: string;
  /** Day you plan to do it, "YYYY-MM-DD". Not a deadline (that is `due`). */
  doOn?: string;
  /** Start time on that day, "HH:MM" on the clock where you are; unset = any time that day. `minutes` is the length. */
  doAt?: string;
  /** Time zone `doAt` was set in (IANA, e.g. "America/New_York"), so a calendar places it right. */
  zone?: string;
  /** Repeats, as an iCalendar rule ("FREQ=WEEKLY;BYDAY=MO"); see core/repeat.ts. */
  repeat?: string;
  /** Repeating tasks: the id of the first task in the series. */
  seriesId?: string;
  kind?: "thought" | "task" | "email" | "note" | "document" | "link" | "voice" | "photo" | "idea";
  createdAt: string;
  completedAt?: string;
  source: Source;
  /** Sync bookkeeping, set by the store (core/taskMerge.ts): last edit, place in the list, last move. */
  updatedAt?: string;
  rank?: number;
  rankedAt?: string;
}

/** A quick idea from the Ideas panel; it remembers the page it was written on. */
export interface Idea {
  id: string;
  text: string;
  createdAt: string;
  updatedAt?: string;
  /** Route path it was written on, e.g. "/projects/p1". */
  page: string;
  /** That page's name when it was written, e.g. "Projects". */
  pageTitle?: string;
  /** Set when the idea was turned into a task. */
  taskId?: string;
}

/** "archived" hides a project everywhere; it can be restored to its previous status. */
export type ProjectStatus = "active" | "on-hold" | "someday" | "completed" | "archived";

export interface Milestone {
  id: string;
  title: string;
  date: string;
  done: boolean;
}

export interface ActivityEntry {
  at: string;
  who: string;
  text: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  outcome: string;
  category: string;
  status: ProjectStatus;
  priority: 1 | 2 | 3;
  start: string;
  deadline?: string;
  color: string;
  milestones: Milestone[];
  collaborators: string[]; // Collaborator ids
  repo?: string;
  zoteroCollection?: string;
  manuscriptId?: string;
  emailIds: string[];
  fileIds: string[];
  notes: string;
  activity: ActivityEntry[];
  summary: string;
  shared: boolean;
  /** Position in "My order" (lower first). Unset projects follow, in stored order. */
  order?: number;
  /** Named group the project is shown under on the Projects page (unset = Ungrouped). */
  groupId?: string;
  /** Status to restore when an archived project is unarchived. */
  statusBeforeArchive?: Exclude<ProjectStatus, "archived">;
  /** How this project's card looks on the Projects board (Edit layout). */
  card?: CardLayout;
}

/** Per-card layout on the Projects board. Unset fields mean the default. */
export interface CardLayout {
  /** normal = one column, wide = two, full = the whole row. */
  size?: "wide" | "full";
  /** Shown in the Pinned section above the groups. */
  pinned?: boolean;
  /** Folded to just the title: tasks hidden. */
  collapsed?: boolean;
  /** Show every task even when the board shows the top 3. */
  showAll?: boolean;
}

export type AccessRole = "owner" | "editor" | "commenter" | "viewer";

export interface Collaborator {
  id: string;
  name: string;
  role: string;
  initials: string;
  color: string;
  access: Record<string, AccessRole>; // projectId → role
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: string; // ISO datetime
  end: string;
  calendar: string;
  location?: string;
  projectId?: string;
  source: Source;
}

export interface Email {
  id: string;
  account: string;
  from: string;
  subject: string;
  snippet: string;
  received: string;
  priority: "high" | "normal" | "low";
  unread: boolean;
  projectId?: string;
  source: Source;
}

export interface Note {
  id: string;
  title: string;
  folder: string;
  tags: string[];
  body: string;
  links: string[];
  updated: string;
}

export interface Reference {
  id: string;
  title: string;
  authors: string;
  year: number;
  journal: string;
  doi?: string;
  pmid?: string;
  collection: string;
  projectId?: string;
  tags: string[];
  hasPdf: boolean;
  read: boolean;
}

export interface ManuscriptSection {
  id: string;
  heading: string;
  body: string;
}

export interface ManuscriptComment {
  id: string;
  author: string;
  sectionId: string;
  text: string;
  resolved: boolean;
  at: string;
}

export interface Manuscript {
  id: string;
  title: string;
  projectId: string;
  journal: string;
  status: "drafting" | "internal review" | "submitted" | "revision" | "accepted";
  wordTarget: number;
  sections: ManuscriptSection[];
  comments: ManuscriptComment[];
  versions: { id: string; at: string; label: string; author: string }[];
  authors: string[];
  updated: string;
}

export type FileArea = "inbox" | "projects" | "reference" | "articles" | "personal" | "work" | "financial" | "archive";

export interface FileItem {
  id: string;
  name: string;
  path: string;
  kind: "pdf" | "docx" | "xlsx" | "image" | "md" | "csv" | "zip" | "other";
  sizeKb: number;
  modified: string;
  area: FileArea;
  tags: string[];
  projectId?: string;
  suggestion?: { name?: string; folder?: string; reason: string };
  duplicateOf?: string;
  lastOpened?: string;
}

export interface Repo {
  name: string;
  description: string;
  language: string;
  openIssues: number;
  openPrs: number;
  lastPush: string;
  projectId?: string;
}

export interface BlogPost {
  id: string;
  title: string;
  status: "idea" | "draft" | "review" | "published";
  updated: string;
  words: number;
  site: "Blog" | "Website";
}

/** A reading that comes back once a month (see core/monthlyReading.ts). */
export interface MonthlyReading {
  title: string;
  /** A URL, or the name of a file in the backend's private reading folder. */
  source: string;
  /** Month it was last opened, "YYYY-MM". */
  readMonth?: string;
}

export interface Settings {
  displayName: string;
  theme: "system" | "light" | "dark";
  density: "compact" | "comfortable";
  sidebarCollapsed: boolean;
  /** Sidebar pages shown on top, in order (unset = App Launcher, Projects, Knowledge Base). */
  sidebarPinned?: string[];
  /** Sidebar pages hidden entirely (still reachable from search and voice; unset = navLayout DEFAULT_HIDDEN). */
  sidebarHidden?: string[];
  /** Sidebar "More" section unfolded. */
  sidebarMoreOpen?: boolean;
  /** Pages that open one of the user's apps instead: route path -> app id in the registry (e.g. "/knowledge" -> a wiki). */
  pageLinks?: Record<string, string>;
  contextPanel: boolean;
  voiceEngine: "auto" | "local-whisper" | "browser" | "text";
  voiceFeedback: boolean;
  backendUrl: string;
  weekStartsMonday: boolean;
  /** Habit Tracker profile to read (the tracker supports several people). */
  habitProfile?: string;
  /** Chrome profiles whose Reading List feeds this CQ OS profile. Unset: all for the first profile, none for others. */
  readingChromeProfiles?: string[];
  /** Monthly reading shown on the dashboard from the 1st of each month until opened. */
  monthlyReading?: MonthlyReading;
  /** Projects page: Ungrouped section folded away. */
  ungroupedCollapsed?: boolean;
  /** Projects page: free-text Mind dump column beside the Reading List. */
  mindDump?: string;
  /** The old Tasks-list note as it was before its items moved into My Tasks. */
  mindDumpBackup?: string;
  /** Projects page: Mind dump column folded to a strip. */
  mindDumpCollapsed?: boolean;
  /** Today's 3 most important things (sticky note under Mind dump). Starts blank each new day. */
  top3?: { date: string; items: string[]; done?: boolean[] };
  /** Projects board: fixed number of card columns (unset = as many as fit). */
  projectColumns?: number;
  /** Projects board: show only each card's first 3 tasks. */
  projectCardTop3?: boolean;
  /** Projects page: the view it opens on (default "log") and how projects are ordered. */
  projectsView?: string;
  /** @deprecated Read before the rapid-log view became the default; ignored now. */
  projectView?: string;
  projectSort?: ProjectSort;
  /** Minimal Projects page: hide stats, toolbar and the side panel. */
  projectsMinimal?: boolean;
  /** Apps set to “Current tab” open in this tab. Off (default): every app opens in a new tab. */
  honorSameTab?: boolean;
  /** Project page: show only the first 3 next actions. */
  projectNextTop3?: boolean;
  /** Project page: collapse the "Linked across the ecosystem" panel. */
  projectLinksCollapsed?: boolean;
  /** Google Calendar's embed address (a reference; events stay in Google). */
  googleCalendarEmbed?: string;
  /** Calendar page: the residency schedule (New Innovations) or Google's embedded calendar. */
  calendarView?: "residency" | "google";
  /** Calendar page: residency block schedule unfolded under Google Calendar (folded by default). */
  calendarResidencyOpen?: boolean;
}

/** A user-named section on the Projects page; groups are stacked by `order`. */
export interface ProjectGroup {
  id: string;
  name: string;
  order: number;
  collapsed?: boolean;
}

export type ProjectSort = "custom" | "priority" | "deadline" | "name" | "progress";

export interface VoiceLogEntry {
  id: string;
  at: string;
  heard: string;
  engine: string;
  command?: string;
  result: string;
  ok: boolean;
}
