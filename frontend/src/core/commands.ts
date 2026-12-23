// Central command registry.
// One set of actions is reachable from visual controls, the command palette,
// keyboard shortcuts, voice, and (later) AI agents/MCP. Voice is just another
// input that produces text; `interpret()` turns text into a command — no LLM or
// cloud service needed.
import type { AppEntry } from "./types";
import { store } from "./store";
import { openSideWindow, outlookUrl } from "./sideWindow";

export interface CommandContext {
  navigate: (to: string) => void;
  back: () => void;
  openApp: (app: AppEntry) => string;
  capture: (text: string, kind?: "voice" | "thought") => void;
  search: (q: string) => void;
  speak?: (text: string) => void;
  /** Log a habit in the user's Habit Tracker; returns the spoken/shown result. */
  logHabit?: (arg: string) => string;
  /** Turn the minimal Projects page on/off; returns the result text. */
  toggleProjectsMinimal?: () => string;
  /** Open the Ideas panel. */
  openIdeas?: () => void;
  openMindDump?: () => void;
  /** Save an idea straight away (voice), tagged with the current page. */
  addIdea?: (text: string) => string;
  /** Open the monthly reading (e.g. Monthly Motivation); null when none is set. */
  openMonthlyReading?: () => string | null;
}

export interface Command {
  id: string;
  title: string;
  group: "Navigate" | "Apps" | "Actions";
  /** Target phrases, e.g. "calendar", "my schedule". Verbs are handled by the parser. */
  phrases: string[];
  icon?: string;
  shortcut?: string; // e.g. "g c"
  /** Optional regexes for commands that take an argument (named group `arg`). */
  patterns?: RegExp[];
  run: (ctx: CommandContext, arg?: string) => string;
}

export interface Interpretation {
  command: Command;
  arg?: string;
  score: number;
  normalized: string;
}

const WAKE = /^(hey |ok |okay )?(cq ?os|cq|see queue|seek you|computer)[, ]+/;
const FILLERS = [
  "please", "can you", "could you", "would you", "will you", "i want to", "i would like to", "i'd like to",
  "id like to", "let's", "lets", "i need to", "for me", "right now", "now", "thanks", "thank you",
];
export const VERBS = [
  "take me to", "navigate to", "bring up", "pull up", "switch to", "show me", "go to", "open up", "load up",
  "open", "show", "launch", "start", "display", "view", "go", "run", "begin", "visit", "check",
];
const DETERMINERS = new Set(["my", "the", "a", "an", "our", "me", "to", "up"]);
const TRAILING = new Set(["app", "application", "page", "view", "section", "screen", "tab", "please"]);

export function normalize(text: string): string {
  let s = text.toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9' @-]+/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  s = s.replace(WAKE, "");
  for (const f of FILLERS) s = s.replace(new RegExp(`(^| )${f}( |$)`, "g"), " ").trim();
  return s.replace(/\s+/g, " ").trim();
}

function stripVerb(s: string): { verb?: string; rest: string } {
  for (const v of VERBS) {
    if (s === v) return { verb: v, rest: "" };
    if (s.startsWith(v + " ")) return { verb: v, rest: s.slice(v.length + 1) };
  }
  return { rest: s };
}

function core(s: string): string {
  const words = s.split(" ").filter(Boolean);
  while (words.length > 1 && DETERMINERS.has(words[0])) words.shift();
  while (words.length > 1 && TRAILING.has(words[words.length - 1])) words.pop();
  return words.join(" ");
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export function similarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
}

function scorePhrase(target: string, phrase: string): number {
  const p = core(normalize(phrase));
  if (!target || !p) return 0;
  if (target === p) return 1;
  const compact = (x: string) => x.replace(/ /g, "");
  if (compact(target) === compact(p)) return 0.97; // "jelly fin" vs "jellyfin"
  const tw = ` ${target} `, pw = ` ${p} `;
  if (tw.includes(pw) || pw.includes(tw)) {
    const ratio = Math.min(target.length, p.length) / Math.max(target.length, p.length);
    return 0.6 + 0.3 * ratio;
  }
  const sim = similarity(compact(target), compact(p));
  return sim >= 0.72 ? sim * 0.88 : 0;
}

/** Turn free text (typed or transcribed) into a command. Pure and deterministic. */
export function interpret(text: string, commands: Command[]): Interpretation | null {
  const normalized = normalize(text);
  if (!normalized) return null;

  // 1. Argument commands (capture, search…)
  for (const c of commands) {
    for (const re of c.patterns ?? []) {
      const m = normalized.match(re);
      if (m?.groups?.arg) return { command: c, arg: m.groups.arg.trim(), score: 1, normalized };
    }
  }

  // 2. Fixed commands: compare the target (verb + determiners stripped) with phrases.
  const { rest } = stripVerb(normalized);
  const candidates = Array.from(new Set([core(rest), core(normalized)])).filter(Boolean);
  let best: Interpretation | null = null;
  commands.forEach((c, index) => {
    for (const phrase of c.phrases) {
      for (const target of candidates) {
        // Earlier-registered commands (built-in navigation) win exact ties.
        const s = scorePhrase(target, phrase) - index * 1e-6;
        if (!best || s > best.score) best = { command: c, score: s, normalized };
      }
    }
  });
  const result = best as Interpretation | null;
  return result && result.score >= 0.62 ? result : null;
}

// ---------------------------------------------------------------------------
// Built-in commands

export interface RouteDef {
  path: string;
  title: string;
  icon: string;
  phrases: string[];
  shortcut?: string;
  section: "Command center" | "Organize" | "Knowledge & research" | "Apps & media" | "System";
}

/** Window event the sidebar listens for to enter its edit mode. */
export const EDIT_SIDEBAR_EVENT = "cq:edit-sidebar";

export const ROUTES: RouteDef[] = [
  { path: "/today", title: "Today", icon: "LayoutDashboard", section: "Command center", phrases: ["today", "today page", "command center", "daily dashboard", "my priorities"] },
  { path: "/launcher", title: "App Launcher", icon: "LayoutGrid", section: "Command center", shortcut: "g l", phrases: ["home", "start page", "main page", "dashboard", "launcher", "app launcher", "apps", "applications", "all apps", "home dashboard", "homepage", "home page", "home server", "server dashboard", "nas dashboard", "my links", "my services", "service dashboard"] },
  { path: "/inbox", title: "GTD Inbox", icon: "Inbox", section: "Command center", shortcut: "g i", phrases: ["inbox", "gtd inbox", "gtd", "capture inbox", "in tray"] },
  { path: "/voice", title: "Voice Assistant", icon: "Mic", section: "Command center", shortcut: "g v", phrases: ["voice", "voice assistant", "assistant", "voice commands"] },
  { path: "/habits", title: "Habits", icon: "CheckCircle2", section: "Organize", phrases: ["habits", "habit tracker", "my habits"] },
  { path: "/tasks", title: "Tasks", icon: "ListChecks", section: "Organize", shortcut: "g t", phrases: ["tasks", "task list", "to do list", "todo list", "to dos", "next actions", "todos"] },
  { path: "/projects", title: "Projects/To-Dos", icon: "FolderKanban", section: "Organize", shortcut: "g p", phrases: ["projects", "project list", "project management", "project board"] },
  { path: "/calendar", title: "Calendar", icon: "CalendarDays", section: "Organize", shortcut: "g c", phrases: ["calendar", "schedule", "agenda", "my schedule", "appointments"] },
  { path: "/email", title: "Email", icon: "Mail", section: "Organize", shortcut: "g e", phrases: ["email", "emails", "mail", "e mail", "email inbox", "unified email"] },
  { path: "/review", title: "Weekly Review", icon: "RotateCcw", section: "Organize", shortcut: "g w", phrases: ["weekly review", "review", "daily review", "my review"] },
  { path: "/finances", title: "Finances", icon: "Wallet", section: "Organize", phrases: ["finances", "financial dashboard", "finance", "money", "budget", "finance dashboard"] },
  { path: "/knowledge", title: "Knowledge Base", icon: "Gem", section: "Knowledge & research", shortcut: "g k", phrases: ["knowledge base", "knowledge", "notes", "my notes", "obsidian notes"] },
  { path: "/research", title: "Research", icon: "Microscope", section: "Knowledge & research", shortcut: "g r", phrases: ["research", "research hub", "my research", "literature"] },
  { path: "/writing", title: "Academic Writing", icon: "PenLine", section: "Knowledge & research", phrases: ["academic writing", "writing", "manuscript", "manuscripts", "editor", "my manuscript"] },
  { path: "/zotero", title: "Zotero", icon: "Library", section: "Knowledge & research", phrases: ["zotero", "references", "reference library", "citations", "zotero library"] },
  { path: "/reading", title: "Reading List", icon: "BookMarked", section: "Knowledge & research", phrases: ["reading list", "my reading list", "read later", "saved articles", "chrome reading list", "things to read"] },
  { path: "/books", title: "Books", icon: "BookOpen", section: "Knowledge & research", phrases: ["books", "my books", "book shelf", "bookshelf", "textbooks", "clinicalkey", "clinical key", "clinical key books", "e books", "ebooks"] },
  { path: "/files", title: "Files & NAS", icon: "HardDrive", section: "Apps & media", shortcut: "g f", phrases: ["files", "my files", "file manager", "documents", "nas files", "file browser"] },
  { path: "/media", title: "Media", icon: "Clapperboard", section: "Apps & media", shortcut: "g m", phrases: ["media", "media hub", "entertainment"] },
  { path: "/github", title: "GitHub", icon: "Github", section: "Apps & media", phrases: ["github activity", "repositories", "repos", "code projects"] },
  { path: "/map", title: "Ecosystem Map", icon: "Network", section: "System", phrases: ["ecosystem map", "ecosystem", "mind map", "map", "system map"] },
  { path: "/infra", title: "Infrastructure", icon: "Server", section: "System", phrases: ["infrastructure", "my infrastructure", "my servers", "servers", "network map", "my networks", "networks", "homelab", "home lab", "self hosted things", "self hosted services", "where things run"] },
  { path: "/architecture", title: "Architecture", icon: "Boxes", section: "System", phrases: ["architecture", "system architecture", "architecture diagram", "diagrams"] },
  { path: "/settings", title: "Settings", icon: "Settings", section: "System", shortcut: "g s", phrases: ["settings", "preferences", "configuration", "options"] },
];

export function buildCommands(apps: AppEntry[]): Command[] {
  const nav: Command[] = ROUTES.map((r) => ({
    id: `nav:${r.path}`,
    title: r.title,
    group: "Navigate",
    icon: r.icon,
    shortcut: r.shortcut,
    phrases: r.phrases,
    run: (ctx) => { ctx.navigate(r.path); return `Opened ${r.title}`; },
  }));

  const actions: Command[] = [
    {
      id: "act:back", title: "Go back", group: "Actions", icon: "ArrowLeft", phrases: ["back", "go back", "previous", "previous page"],
      run: (ctx) => { ctx.back(); return "Went back"; },
    },
    {
      id: "act:monthly-reading", title: "Open monthly reading (Monthly Motivation)", group: "Actions", icon: "BookOpen",
      phrases: ["monthly motivation", "my monthly motivation", "monthly reading", "my monthly reading", "motivation"],
      run: (ctx) => {
        const msg = ctx.openMonthlyReading?.();
        if (msg) return msg;
        ctx.navigate("/settings?tab=general");
        return "No monthly reading set yet — add one in Settings";
      },
    },
    {
      id: "act:log-habit", title: "Log a habit", group: "Actions", icon: "CheckCircle2", phrases: ["log a habit", "log habit"],
      patterns: [/^(?:log|mark|record|track|tick off|tick|i did|i've done|ive done|did)(?: my)? (?<arg>.+)$/],
      run: (ctx, arg) => {
        if (!arg || !ctx.logHabit) { ctx.navigate("/habits"); return "Opened habits"; }
        return ctx.logHabit(arg);
      },
    },
    {
      id: "act:mind-dump", title: "Tasks list (quick checklist)", group: "Actions", icon: "ListChecks", shortcut: "Alt D",
      phrases: ["tasks list", "open tasks list", "my tasks list", "task list", "open task list", "quick tasks", "mind dump", "open mind dump", "my mind dump", "brain dump", "open brain dump", "scratch pad", "scratchpad"],
      run: (ctx) => { ctx.openMindDump?.(); return "Opened Tasks list"; },
    },
    {
      id: "act:outlook-side", title: "Open Outlook beside CQ OS", group: "Actions", icon: "Mail",
      phrases: ["outlook side", "outlook beside", "open outlook beside", "open outlook side window", "outlook side window", "side outlook"],
      run: () => { openSideWindow(outlookUrl(), "cqos-outlook"); return "Opened Outlook beside CQ OS"; },
    },
    {
      id: "act:tasks-column", title: "Show or hide the Tasks column (Projects)", group: "Actions", icon: "PanelRightOpen",
      phrases: ["tasks column", "toggle tasks column", "show tasks column", "hide tasks column", "show my tasks column", "hide my tasks column"],
      run: (ctx) => {
        const hide = !store.get("settings").mindDumpCollapsed;
        store.set("settings", (s) => ({ ...s, mindDumpCollapsed: hide || undefined }));
        if (!/^\/projects(\?|$)/.test(window.location.hash.slice(1))) ctx.navigate("/projects");
        return hide ? "Tasks column hidden" : "Tasks column shown";
      },
    },
    {
      id: "act:export-projects", title: "Export projects (download a backup)", group: "Actions", icon: "Download",
      phrases: ["export projects", "export my projects", "back up projects", "backup projects", "download projects", "project backup"],
      run: (ctx) => { ctx.navigate("/projects?backup=export"); return "Downloading a backup of your projects"; },
    },
    {
      id: "act:import-projects", title: "Import projects (from a backup file)", group: "Actions", icon: "Upload",
      phrases: ["import projects", "import my projects", "restore projects", "load projects", "upload projects"],
      run: (ctx) => { ctx.navigate("/projects?backup=import"); return "Choose a project backup to import"; },
    },
    // Before capture, so "idea …" goes to Ideas rather than the GTD inbox.
    {
      id: "act:ideas", title: "Ideas (write one down)", group: "Actions", icon: "Lightbulb",
      phrases: ["ideas", "my ideas", "open ideas", "idea panel", "new idea", "write an idea", "jot an idea", "idea box"],
      patterns: [/^(?:new |add an? |save an? |note an? |jot down an? |write down an? )?idea(?: that| about)?[:,]? (?<arg>.+)$/],
      run: (ctx, arg) => {
        if (arg && ctx.addIdea) return ctx.addIdea(arg);
        ctx.openIdeas?.();
        return "Opened Ideas";
      },
    },
    {
      id: "act:capture", title: "Quick capture to GTD inbox", group: "Actions", icon: "Plus", phrases: ["quick capture", "capture"],
      patterns: [
        /^(?!(?:add|create|new|make)(?: a| an)?(?: new)? idea$)(?:add|capture|create|new|make)(?: a| an)?(?: new)?(?: task| note| todo| to do| reminder| thought| idea)?(?: to(?: my)? inbox)?(?: to| that| saying| called|:)? (?<arg>.+)$/,
        /^(?:remind me|reminder) (?:to )?(?<arg>.+)$/,
        /^(?:note|jot down|write down) (?:that )?(?<arg>.+)$/,
      ],
      run: (ctx, arg) => {
        if (!arg) { ctx.navigate("/inbox"); return "Opened GTD inbox"; }
        ctx.capture(arg, "voice");
        return `Captured to inbox: “${arg}”`;
      },
    },
    {
      id: "act:search", title: "Search everything", group: "Actions", icon: "Search", phrases: ["search", "universal search"],
      patterns: [/^(?:search|find|look up|lookup|search for|find me)(?: for)? (?<arg>.+)$/],
      run: (ctx, arg) => { ctx.search(arg ?? ""); return arg ? `Searching for “${arg}”` : "Opened search"; },
    },
    {
      id: "act:engage", title: "What should I work on next?", group: "Actions", icon: "Compass",
      phrases: ["what should i work on next", "what should i work on", "what's next", "whats next", "next action", "what next", "engage"],
      run: (ctx) => { ctx.navigate("/tasks?view=engage"); return "Showing suggested next actions"; },
    },
    {
      id: "act:upcoming", title: "What’s coming up (tasks and shifts by day)", group: "Actions", icon: "CalendarDays",
      phrases: ["what's coming up", "whats coming up", "upcoming", "upcoming tasks", "my upcoming tasks", "my plan", "plan for the week", "this week's tasks"],
      run: (ctx) => { ctx.navigate("/tasks?view=upcoming"); return "Showing what’s coming up"; },
    },
    {
      id: "act:share-days-off", title: "Share my days off (link for friends)", group: "Actions", icon: "Share2",
      phrases: ["share my days off", "share my schedule", "share days off", "days off link", "send my schedule"],
      run: (ctx) => { ctx.navigate("/calendar?share=1"); return "Opening your days-off link"; },
    },
    {
      id: "act:waiting", title: "What am I waiting on?", group: "Actions", icon: "Hourglass",
      phrases: ["what am i waiting on", "what am i waiting for", "waiting for", "waiting on", "waiting list"],
      run: (ctx) => { ctx.navigate("/tasks?view=waiting"); return "Showing waiting-for list"; },
    },
    {
      id: "act:nas-books", title: "NAS books (on the Books page)", group: "Actions", icon: "Library",
      phrases: ["nas books", "nas library", "my nas books", "library books", "show nas books"],
      run: (ctx) => { ctx.navigate("/books?source=nas"); return "Showing your NAS books"; },
    },
    {
      id: "act:someday", title: "Someday / maybe list", group: "Actions", icon: "Sparkles",
      phrases: ["someday", "someday maybe", "someday list", "show someday"],
      run: (ctx) => { ctx.navigate("/tasks?view=someday"); return "Showing someday / maybe"; },
    },
    {
      id: "act:reference", title: "Reference list", group: "Actions", icon: "Library",
      phrases: ["reference list", "reference items", "show reference"],
      run: (ctx) => { ctx.navigate("/tasks?view=reference"); return "Showing reference items"; },
    },
    {
      id: "act:briefing", title: "Start my day (briefing)", group: "Actions", icon: "Sunrise",
      phrases: ["start my day", "morning briefing", "briefing", "daily briefing", "read me my schedule", "read my schedule"],
      run: (ctx) => { ctx.navigate("/today?briefing=1"); return "Opened today's briefing"; },
    },
    {
      id: "act:edit-sidebar", title: "Edit sidebar (pin, hide, reorder pages)", group: "Actions", icon: "Pencil",
      phrases: ["edit sidebar", "customize sidebar", "edit the sidebar", "arrange sidebar", "edit menu", "customize menu"],
      run: () => {
        if (typeof window !== "undefined") window.dispatchEvent(new Event(EDIT_SIDEBAR_EVENT));
        return "Editing the sidebar";
      },
    },
    {
      id: "act:projects-minimal", title: "Toggle minimal projects view", group: "Actions", icon: "Minimize2",
      phrases: ["minimal mode", "minimal view", "toggle minimal mode", "minimal projects", "projects minimal mode", "hide project controls"],
      run: (ctx) => {
        const onProjects = typeof window !== "undefined" && window.location.hash.startsWith("#/projects");
        if (!onProjects) ctx.navigate("/projects");
        return ctx.toggleProjectsMinimal ? ctx.toggleProjectsMinimal() : "Opened projects";
      },
    },
    {
      id: "act:google-calendar", title: "Show Google Calendar", group: "Actions", icon: "CalendarDays",
      phrases: ["google calendar", "open google calendar", "show google calendar", "show my google calendar"],
      run: () => { window.open("https://calendar.google.com/calendar/r", "_blank", "noopener"); return "Opened Google Calendar"; },
    },
    {
      id: "act:residency-schedule", title: "Show residency schedule", group: "Actions", icon: "Stethoscope",
      phrases: ["residency schedule", "show my residency schedule", "rotation schedule", "my rotations", "rotations", "new innovations", "my shifts",
        "block schedule", "intern year", "intern year schedule", "residency year", "year at a glance"],
      run: (ctx) => { ctx.navigate("/calendar"); return "Opened residency schedule"; },
    },
    {
      id: "act:infra-projects", title: "Where do my projects run?", group: "Actions", icon: "Server",
      phrases: ["where do my projects run", "where are my projects running", "where are my projects deployed", "project hosting", "where is everything running"],
      run: (ctx) => { ctx.navigate("/infra?view=projects"); return "Showing where each project runs"; },
    },
    {
      id: "act:infra-edit", title: "Edit my infrastructure inventory", group: "Actions", icon: "Pencil",
      phrases: ["edit infrastructure", "edit my infrastructure", "edit my servers", "add a server", "update my inventory"],
      run: (ctx) => { ctx.navigate("/infra?view=edit"); return "Editing your infrastructure inventory"; },
    },
    {
      id: "act:daily-review", title: "Start daily review", group: "Actions", icon: "Sun",
      phrases: ["daily review", "start daily review"],
      run: (ctx) => { ctx.navigate("/review?mode=daily"); return "Started daily review"; },
    },
    {
      id: "act:sync-reading-list", title: "Import my Chrome reading list", group: "Actions", icon: "BookMarked",
      phrases: ["import reading list", "sync reading list", "import my chrome reading list", "refresh reading list", "update reading list"],
      run: (ctx) => { ctx.navigate("/reading?sync=1"); return "Importing your Chrome reading list"; },
    },
    {
      id: "act:monthly-review", title: "Start monthly review", group: "Actions", icon: "Calendar",
      phrases: ["monthly review", "start monthly review", "start my monthly review"],
      run: (ctx) => { ctx.navigate("/review?mode=monthly"); return "Started monthly review"; },
    },
  ];

  const appCommands: Command[] = [...apps]
    .sort((a, b) => a.order - b.order)
    .map((a) => ({
      id: `app:${a.id}`,
      title: `Open ${a.name}`,
      group: "Apps" as const,
      icon: a.icon,
      phrases: [a.name, ...a.aliases],
      run: (ctx: CommandContext) => ctx.openApp(a),
    }));

  // Order matters for ties: navigation, then actions, then registry apps.
  return [...nav, ...actions, ...appCommands];
}
