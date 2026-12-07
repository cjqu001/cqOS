// OS context: wires the command registry to navigation, toasts, voice and capture.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ROUTES, buildCommands, interpret, type Command, type CommandContext } from "./commands";
import { newIdea, pageTitle } from "./ideas";
import { uid } from "./dates";
import { store, useCollection, useSettings } from "./store";
import type { AppEntry, Task } from "./types";
import { useBackend } from "./backend";
import { liveHabits, logHabit } from "./habitFeed";
import { describeEdit, parseHabitLog, resolveHabitLog } from "./habitVoice";
import { openMonthlyReading } from "./monthlyReading";
import { engines, listen, pickEngine, speak, type EngineInfo, type Listening } from "./voice";

export interface Toast { id: string; text: string; action?: { label: string; run: () => void } }

export type VoiceState = "idle" | "listening" | "processing";

export interface VoiceTrace {
  heard: string;
  interim?: string;
  command?: string;
  result?: string;
  ok?: boolean;
  engine: string;
}

interface OS {
  commands: Command[];
  run: (text: string, engine?: string) => { ok: boolean; result: string; command?: Command };
  runCommand: (c: Command, arg?: string) => string;
  toast: (text: string, action?: Toast["action"]) => void;
  toasts: Toast[];
  dismissToast: (id: string) => void;
  palette: { open: boolean; query: string };
  openPalette: (query?: string) => void;
  closePalette: () => void;
  captureOpen: boolean;
  setCaptureOpen: (v: boolean) => void;
  ideasOpen: boolean;
  setIdeasOpen: (v: boolean | ((v: boolean) => boolean)) => void;
  capture: (title: string, kind?: Task["kind"]) => void;
  openApp: (app: AppEntry) => string;
  voice: { state: VoiceState; trace: VoiceTrace | null; engine: EngineInfo; engines: EngineInfo[]; error?: string };
  toggleVoice: () => void;
  clearTrace: () => void;
}

const Ctx = createContext<OS | null>(null);

export function useOS(): OS {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOS outside OSProvider");
  return v;
}

export function OSProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [apps] = useCollection("apps");
  const [settings] = useSettings();
  const backend = useBackend();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [palette, setPalette] = useState({ open: false, query: "" });
  const [captureOpen, setCaptureOpen] = useState(false);
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [trace, setTrace] = useState<VoiceTrace | null>(null);
  const [voiceError, setVoiceError] = useState<string>();
  const listening = useRef<Listening | null>(null);

  const commands = useMemo(() => buildCommands(apps), [apps]);
  const engineList = useMemo(() => engines(backend.ok, backend.whisper), [backend.ok, backend.whisper]);
  const engine = pickEngine(settings.voiceEngine, engineList);

  // Track recently visited routes for the dashboard.
  useEffect(() => {
    const path = location.pathname;
    store.set("recent", (r) => [path, ...r.filter((p) => p !== path)].slice(0, 12));
  }, [location.pathname]);

  const toast = useCallback((text: string, action?: Toast["action"]) => {
    const id = uid("toast");
    setToasts((t) => [...t.slice(-3), { id, text, action }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 9000 : 3500);
  }, []);

  const capture = useCallback((title: string, kind: Task["kind"] = "thought") => {
    const t: Task = { id: uid("t"), title, status: "inbox", kind, createdAt: new Date().toISOString(), source: "user" };
    store.set("tasks", (prev) => [t, ...prev]);
  }, []);

  const openApp = useCallback((app: AppEntry): string => {
    if (app.url) {
      if (app.embed && app.route) { navigate(app.route); return `Opened ${app.name}`; }
      if (app.openIn === "same") { window.location.assign(app.url); return `Opened ${app.name}`; }
      const w = window.open(app.url, "_blank");
      // Pop-up blockers can stop window.open after an async voice result,
      // so offer a one-click fallback.
      if (w) w.opener = null;
      else toast(`${app.name}`, { label: "Open in new tab", run: () => window.open(app.url, "_blank", "noopener") });
      return `Opened ${app.name}`;
    }
    if (app.route) { navigate(app.route); return `Opened ${app.name}`; }
    navigate(`/launcher?configure=${app.id}`);
    return `${app.name} has no URL yet — opened its settings`;
  }, [navigate, toast]);

  const ctx: CommandContext = useMemo(() => ({
    navigate: (to: string) => navigate(to),
    back: () => navigate(-1),
    openApp,
    capture: (text: string, kind?: "voice" | "thought") => capture(text, kind),
    search: (q: string) => setPalette({ open: true, query: q }),
    speak: settings.voiceFeedback ? speak : undefined,
    toggleProjectsMinimal: () => {
      const on = !store.get("settings").projectsMinimal;
      store.set("settings", (s) => ({ ...s, projectsMinimal: on }));
      return on ? "Minimal projects view on" : "Full projects view on";
    },
    openMonthlyReading,
    openIdeas: () => setIdeasOpen(true),
    addIdea: (text: string) => {
      const path = window.location.hash.replace(/^#/, "").split("?")[0] || "/";
      store.set("ideas", (xs) => [newIdea(text.trim(), path, pageTitle(path, ROUTES)), ...xs]);
      return `Idea saved: “${text.trim()}”`;
    },
    logHabit: (arg: string) => {
      const habits = liveHabits();
      if (!habits.length) return "Habit logging needs your Habit Tracker connected (backend running + URL in the launcher)";
      const parsed = parseHabitLog(arg);
      if (!parsed) return "Which habit? Try “log pushups 10” or “mark multivitamins done”.";
      const r = resolveHabitLog(parsed, habits);
      if ("error" in r) return r.error;
      const msg = describeEdit(r.habit, parsed.day, r.edit, undefined, r.added);
      void logHabit(r.habit.trackerId!, parsed.day, r.edit).then((res) => {
        if (!res.ok) toast(`Couldn’t save to Habit Tracker: ${res.error}`);
      });
      return msg;
    },
  }), [navigate, openApp, capture, settings.voiceFeedback, toast]);

  const runCommand = useCallback((c: Command, arg?: string) => c.run(ctx, arg), [ctx]);

  const run = useCallback((text: string, engineName = "text") => {
    const hit = interpret(text, commands);
    const result = hit ? runCommand(hit.command, hit.arg) : `No command matched “${text}”. Try “open calendar” or “add task …”.`;
    const ok = !!hit;
    setTrace({ heard: text, command: hit ? hit.command.title + (hit.arg ? ` — “${hit.arg}”` : "") : undefined, result, ok, engine: engineName });
    store.set("voiceLog", (log) => [{ id: uid("v"), at: new Date().toISOString(), heard: text, engine: engineName, command: hit?.command.id, result, ok }, ...log].slice(0, 100));
    if (settings.voiceFeedback && engineName !== "text") speak(result);
    if (!ok) toast(result);
    return { ok, result, command: hit?.command };
  }, [commands, runCommand, settings.voiceFeedback, toast]);

  const toggleVoice = useCallback(async () => {
    if (listening.current) { listening.current.stop(); listening.current = null; return; }
    setVoiceError(undefined);
    if (engine.id === "text") {
      setPalette({ open: true, query: "" });
      toast("No speech engine available here — type a command.");
      return;
    }
    setTrace({ heard: "", engine: engine.label });
    const hints = apps.flatMap((a) => [a.name]).slice(0, 40);
    listening.current = await listen(engine.id, {
      hints,
      onState: (s) => { setVoiceState(s); if (s === "idle") listening.current = null; },
      onInterim: (t) => setTrace((p) => ({ ...(p ?? { engine: engine.label, heard: "" }), interim: t })),
      onFinal: (t) => { listening.current = null; run(t, engine.label); },
      onError: (m) => { listening.current = null; setVoiceError(m); setTrace((p) => ({ ...(p ?? { engine: engine.label, heard: "" }), result: m, ok: false })); },
    });
  }, [engine, apps, run, toast]);

  // Global keyboard shortcuts.
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => ({ open: !p.open, query: "" })); return; }
      if (e.altKey && e.key.toLowerCase() === "m") { e.preventDefault(); void toggleVoice(); return; }
      if (e.altKey && e.key.toLowerCase() === "n") { e.preventDefault(); setCaptureOpen(true); return; }
      if (e.altKey && e.key.toLowerCase() === "i") { e.preventDefault(); setIdeasOpen((v) => !v); return; }
      if (e.key === "Escape" && listening.current) { listening.current.cancel(); listening.current = null; setVoiceState("idle"); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); setPalette({ open: true, query: "" }); return; }
      if (e.key === "g") { pendingG = Date.now(); return; }
      if (pendingG && Date.now() - pendingG < 1200) {
        const sc = `g ${e.key.toLowerCase()}`;
        const c = commands.find((x) => x.shortcut === sc);
        pendingG = 0;
        if (c) { e.preventDefault(); runCommand(c); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commands, runCommand, toggleVoice]);

  const value: OS = {
    commands, run, runCommand, toast, toasts,
    dismissToast: (id) => setToasts((t) => t.filter((x) => x.id !== id)),
    palette,
    openPalette: (query = "") => setPalette({ open: true, query }),
    closePalette: () => setPalette({ open: false, query: "" }),
    captureOpen, setCaptureOpen, capture, openApp,
    ideasOpen, setIdeasOpen,
    voice: { state: voiceState, trace, engine, engines: engineList, error: voiceError },
    toggleVoice: () => void toggleVoice(),
    clearTrace: () => setTrace(null),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
