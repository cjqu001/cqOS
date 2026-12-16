import { describe, expect, it } from "vitest";
import { buildCommands, interpret, normalize, similarity } from "../core/commands";
import { DEFAULT_APPS } from "../data/apps";
import { VOICE_SPEC } from "../apps/system/Voice";
import type { AppEntry } from "../core/types";
import fixture from "../../../tests/fixtures/voice_transcripts.json";

const commands = buildCommands(DEFAULT_APPS);
const id = (t: string) => interpret(t, commands)?.command.id;

describe("normalize", () => {
  it("strips wake words, fillers and punctuation", () => {
    expect(normalize("Hey CQ, could you please open Jellyfin!")).toBe("open jellyfin");
    expect(normalize("Go back!")).toBe("go back");
  });
  it("similarity is 1 for equal strings", () => { expect(similarity("abc", "abc")).toBe(1); });
});

describe("interpret — handoff voice commands", () => {
  it.each(VOICE_SPEC)("“%s” → %s", (utterance, expected) => {
    expect(id(utterance)).toBe(expected);
  });
});

describe("interpret — variations", () => {
  it("handles natural variations and mishearings", () => {
    expect(id("could you show me my agenda")).toBe("nav:/calendar");
    expect(id("open my block schedule")).toBe("act:residency-schedule");
    expect(id("show my rotations")).toBe("act:residency-schedule");
    expect(id("bring up the launcher")).toBe("nav:/launcher");
    expect(id("open jelly fin")).toBe("app:jellyfin");
    expect(id("open zotaro")).toBe("nav:/zotero"); // fuzzy
    expect(id("launch whats app")).toBe("app:whatsapp");
    expect(id("open my e book reader")).toBe("app:ebooks");
  });
  it("extracts arguments for capture and search", () => {
    const c = interpret("add a task to email the dean about funding", commands);
    expect(c?.command.id).toBe("act:capture");
    expect(c?.arg).toBe("email the dean about funding");
    const r = interpret("remind me to renew my license tomorrow", commands);
    expect(r?.arg).toBe("renew my license tomorrow");
    const s = interpret("find the article about telehealth", commands);
    expect(s?.command.id).toBe("act:search");
    expect(s?.arg).toBe("the article about telehealth");
  });
  it("opens Ideas or saves one straight from voice", () => {
    for (const t of ["ideas", "open ideas", "new idea"]) expect(id(t)).toBe("act:ideas");
    const hit = interpret("idea: a calmer weekly review template", commands);
    expect(hit?.command.id).toBe("act:ideas");
    expect(hit?.arg).toBe("a calmer weekly review template");
    expect(interpret("new idea about telehealth follow-ups", commands)?.arg).toBe("telehealth follow ups");
  });
  it("opens sidebar editing", () => {
    for (const t of ["edit sidebar", "customize the sidebar", "edit menu"]) expect(id(t)).toBe("act:edit-sidebar");
  });
  it("toggles the minimal projects view", () => {
    for (const t of ["minimal mode", "turn on minimal mode", "minimal view", "hide project controls"]) expect(id(t)).toBe("act:projects-minimal");
    expect(id("projects")).toBe("nav:/projects");
  });
  it("opens Google Calendar without stealing plain calendar phrases", () => {
    expect(id("open google calendar")).toBe("act:google-calendar");
    expect(id("show my google calendar")).toBe("act:google-calendar");
    expect(id("calendar")).toBe("nav:/calendar");
    expect(id("show my agenda")).toBe("nav:/calendar");
  });
  it("returns null for nonsense", () => {
    expect(interpret("purple elephant marmalade", commands)).toBeNull();
    expect(interpret("", commands)).toBeNull();
  });
});

describe("registry-driven voice commands", () => {
  it("a newly added launcher app is voice-addressable without code changes", () => {
    const app: AppEntry = { ...DEFAULT_APPS[0], id: "kavita", name: "Kavita", aliases: ["comics server"], route: undefined, url: "http://nas:5000", order: 99 };
    const cmds = buildCommands([...DEFAULT_APPS, app]);
    expect(interpret("open kavita", cmds)?.command.id).toBe("app:kavita");
    expect(interpret("launch my comics server", cmds)?.command.id).toBe("app:kavita");
  });
});

describe("real transcripts from local Whisper (scripts/voice_e2e.py)", () => {
  const rows = (fixture as { results: { transcript: string; expected: string }[] }).results;
  it.each(rows.map((r) => [r.transcript, r.expected]))("“%s” → %s", (t, expected) => {
    expect(id(t)).toBe(expected);
  });
});

describe("interpret — project backup and the Tasks list", () => {
  it("maps backup and Tasks list phrases", () => {
    expect(id("export projects")).toBe("act:export-projects");
    expect(id("import projects")).toBe("act:import-projects");
    expect(id("open tasks list")).toBe("act:mind-dump");
    expect(id("mind dump")).toBe("act:mind-dump");
    expect(id("hide tasks column")).toBe("act:tasks-column");
  });
});
