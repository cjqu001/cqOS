import { describe, expect, it } from "vitest";
import { parseQuickAdd, planLabel, taskFromText } from "../core/quickAdd";
import { nextOccurrence, repeatLabel } from "../core/repeat";

const now = new Date(2026, 11, 15, 10, 0); // Tuesday, Dec 15 2026, 10:00
const projects = [{ id: "p1", name: "QI: Sepsis bundle", status: "active" as const }, { id: "p2", name: "Old study", status: "archived" as const }];
const q = (s: string, ignore?: string[]) => { const r = parseQuickAdd(s, { now, projects, ignore }); delete r.fields.zone; return { title: r.title, ...r.fields }; };

describe("parseQuickAdd", () => {
  it.each([
    ["call the lab tomorrow 3pm for 30m @calls", { title: "call the lab", doOn: "2026-12-16", doAt: "15:00", minutes: 30, context: "@calls" }],
    ["buy milk", { title: "buy milk" }],
    ["Pay rent friday", { title: "Pay rent", doOn: "2026-12-18" }],
    ["Meet Sam next friday at 2", { title: "Meet Sam", doOn: "2026-12-25", doAt: "14:00" }],
    ["tuesday clinic prep", { title: "clinic prep", doOn: "2026-12-22" }],
    ["submit abstract by jan 5", { title: "submit abstract", due: "2027-01-05" }],
    ["renew license due 12/20", { title: "renew license", due: "2026-12-20" }],
    ["work on poster thursday due friday", { title: "work on poster", doOn: "2026-12-17", due: "2026-12-18" }],
    ["trash out every monday 7pm", { title: "trash out", repeat: "FREQ=WEEKLY;BYDAY=MO", doOn: "2026-12-21", doAt: "19:00" }],
    ["water plants every other day", { title: "water plants", repeat: "FREQ=DAILY;INTERVAL=2", doOn: "2026-12-15" }],
    ["pre-round every weekday at 6:30am", { title: "pre-round", repeat: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", doOn: "2026-12-16", doAt: "06:30" }],
    ["gym every mon, wed and fri", { title: "gym", repeat: "FREQ=WEEKLY;BYDAY=MO,WE,FR", doOn: "2026-12-16" }],
    ["check in with Dr. Lee in 2 weeks", { title: "check in with Dr. Lee", doOn: "2026-12-29" }],
    ["email PD !", { title: "email PD", important: true }],
    ["draft methods #sepsis tonight", { title: "draft methods", projectId: "p1", doOn: "2026-12-15", doAt: "20:00" }],
    ["lunch with Ana at noon", { title: "lunch with Ana", doOn: "2026-12-15", doAt: "12:00" }],
    ["standup 9am", { title: "standup", doOn: "2026-12-16", doAt: "09:00" }],
    ["call mom tomorrow at 3 30 pm", { title: "call mom", doOn: "2026-12-16", doAt: "15:30" }],
  ])("%s", (text, want) => expect(q(text)).toEqual(want));

  it.each([
    "read about 5/5 strength grading", "take 1/2 tab", "write the weekly report", "BP was 120/80", "the sun room needs paint",
    "order 5mg tablets", "may need a new laptop", "ask about q4h dosing", "look up #nosuchproject", "review chapter 12", "a 10 day course", "tell Levi I lost half a day on 12/14",
  ])("leaves “%s” alone", (text) => expect(q(text)).toEqual({ title: text }));

  it("gives back a phrase you say isn't a date", () => {
    expect(q("watch Freaky Friday", ["Friday"])).toEqual({ title: "watch Freaky Friday" });
    expect(q("watch Freaky Friday tomorrow", ["Friday"])).toEqual({ title: "watch Freaky Friday", doOn: "2026-12-16" });
  });

  it("makes a task from several lines, a link, or just a date", () => {
    expect(taskFromText("call lab tomorrow\nask for CBC\nfax 555", { now })).toMatchObject({ title: "call lab", doOn: "2026-12-16", notes: "ask for CBC\nfax 555", status: "next" });
    expect(taskFromText("https://example.org/2026/12/20/post", { now })).toMatchObject({ title: "https://example.org/2026/12/20/post", kind: "link" });
    expect(taskFromText("tomorrow 3pm", { now })).toMatchObject({ title: "tomorrow 3pm", doOn: "2026-12-16" });
    expect(taskFromText("   ", { now })).toBeNull();
  });

  it("labels a plan", () => {
    expect(planLabel({ doOn: "2026-12-15", doAt: "15:00", minutes: 90 }, now)).toBe("Today 3:00 PM · 1h 30m");
    expect(planLabel({ doOn: "2026-12-18" }, now)).toBe("Friday");
    expect(planLabel({ doOn: "2027-01-04" }, now)).toBe("Mon, Jan 4, 2027");
  });
});

describe("repeats", () => {
  it.each([
    ["FREQ=DAILY", "2026-12-15", "2026-12-15", "2026-12-16"],
    ["FREQ=DAILY;INTERVAL=3", "2026-12-10", "2026-12-15", "2026-12-16"],
    ["FREQ=WEEKLY;BYDAY=MO,TH", "2026-12-14", "2026-12-14", "2026-12-17"],
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO", "2026-12-14", "2026-12-14", "2026-12-28"],
    ["FREQ=WEEKLY", "2026-12-15", "2026-12-15", "2026-12-22"],
    ["FREQ=MONTHLY", "2027-01-31", "2027-01-31", "2027-03-31"],
    ["FREQ=YEARLY", "2026-12-15", "2026-12-15", "2027-12-15"],
  ])("%s from %s after %s is %s", (rule, start, after, want) => expect(nextOccurrence(rule, start, after)).toBe(want));
  it("reads as words", () => {
    expect(repeatLabel("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR")).toBe("Every weekday");
    expect(repeatLabel("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO")).toBe("Every 2 weeks on Monday");
    expect(repeatLabel("FREQ=DAILY")).toBe("Every day");
  });
});
