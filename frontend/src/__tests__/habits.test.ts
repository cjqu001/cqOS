import { describe, expect, it } from "vitest";
import { addToDay, applyEdit, habitProfile, liveToHabits, nextCheckEdit, type LiveHabitRecord } from "../core/habitFeed";
import { describeEdit, matchHabit, parseHabitLog, resolveHabitLog } from "../core/habitVoice";
import { buildCommands, interpret } from "../core/commands";
import { DEFAULT_APPS } from "../data/apps";

const rec = (id: number, name: string, inputType = "number", values: Record<string, number> = {}, missed: Record<string, boolean> = {}): LiveHabitRecord => ({
  id: `ht-${id}`, trackerId: id, name, unit: inputType === "check" ? "days" : "count", target: 1, inputType, color: "#123456", values, missed,
});
const HABITS = liveToHabits([
  rec(8, "pushup"), rec(9, "glute sqz"), rec(12, "sprints"), rec(47, "multivitamins", "check"),
  rec(5, "snatch kb"), rec(53, "pullup"), rec(54, "farmers carry KB", "check"),
]);
const TODAY = "2026-11-27";

describe("habit voice parsing", () => {
  it.each([
    ["pushups 5", "pushups", { value: 5 }, TODAY],
    ["5 pushups", "pushups", { value: 5 }, TODAY],
    ["twenty glute sqz", "glute sqz", { value: 20 }, TODAY],
    ["pushup twenty five", "pushup", { value: 25 }, TODAY],
    ["multivitamins done", "multivitamins", undefined, TODAY],
    ["sprints as missed yesterday", "sprints", { missed: true }, "2026-11-26"],
    ["pullups 3 for yesterday", "pullups", { value: 3 }, "2026-11-26"],
    ["clear pushup", "pushup", { clear: true }, TODAY],
    ["10 reps of pushups", "pushups", { value: 10 }, TODAY],
    // 2026-11-27 is a Friday
    ["pushups 20 on monday", "pushups", { value: 20 }, "2026-11-23"],
    ["sprints missed last wednesday", "sprints", { missed: true }, "2026-11-25"],
    ["pushups 5 on friday", "pushups", { value: 5 }, TODAY],
    ["pushups 12 the day before yesterday", "pushups", { value: 12 }, "2026-11-25"],
    ["pushups 8 three days ago", "pushups", { value: 8 }, "2026-11-24"],
  ])("%s", (arg, name, edit, day) => {
    const p = parseHabitLog(arg, TODAY)!;
    expect(p.name).toBe(name);
    expect(p.edit).toEqual(edit);
    expect(p.day).toBe(day);
  });

  it("matches spoken names to tracker habits, allowing plurals and small mishearings", () => {
    expect(matchHabit("pushups", HABITS)?.name).toBe("pushup");
    expect(matchHabit("pull ups", HABITS)?.name).toBe("pullup");
    expect(matchHabit("multi vitamins", HABITS)?.name).toBe("multivitamins");
    expect(matchHabit("glute squeeze", HABITS)?.name).toBe("glute sqz");
    expect(matchHabit("meditation", HABITS)).toBeUndefined();
  });

  it("resolves check habits without a number and asks for a count otherwise", () => {
    const done = resolveHabitLog(parseHabitLog("multivitamins done", TODAY)!, HABITS);
    expect(done).toMatchObject({ habit: { name: "multivitamins" }, edit: { value: 1 } });
    const vague = resolveHabitLog(parseHabitLog("pushups done", TODAY)!, HABITS);
    expect("error" in vague && vague.error).toMatch(/How many pushup/);
    const unknown = resolveHabitLog(parseHabitLog("meditation 10", TODAY)!, HABITS);
    expect("error" in unknown && unknown.error).toMatch(/No habit called/);
  });

  it("adds to the day's total for “more”, and refuses it for checkboxes", () => {
    const [push] = liveToHabits([rec(8, "pushup", "number", { [TODAY]: 15 })]);
    const p = parseHabitLog("10 more pushups", TODAY)!;
    expect(p).toMatchObject({ name: "pushups", add: true, edit: { value: 10 } });
    const r = resolveHabitLog(p, [push]);
    expect(r).toMatchObject({ edit: { value: 25 }, added: 10 });
    if ("edit" in r) expect(describeEdit(r.habit, TODAY, r.edit, TODAY, r.added)).toBe("Added 10 to pushup today — total 25");
    expect(parseHabitLog("another 5 pullups yesterday", TODAY)).toMatchObject({ name: "pullups", add: true, edit: { value: 5 }, day: "2026-11-26" });
    const chk = resolveHabitLog(parseHabitLog("another multivitamins 1", TODAY)!, HABITS);
    expect("error" in chk && chk.error).toMatch(/checkbox/);
  });

  it("describes what was saved", () => {
    expect(describeEdit(HABITS[0], TODAY, { value: 5 }, TODAY)).toBe("Logged pushup: 5 today");
    expect(describeEdit(HABITS[3], TODAY, { value: 1 }, TODAY)).toBe("Marked multivitamins done today");
    expect(describeEdit(HABITS[2], TODAY, { missed: true }, TODAY)).toBe("Marked sprints missed today");
    expect(describeEdit(HABITS[0], "2026-11-26", { value: 3 }, TODAY)).toBe("Logged pushup: 3 yesterday");
    expect(describeEdit(HABITS[0], "2026-11-23", { value: 3 }, TODAY)).toMatch(/^Logged pushup: 3 on /);
  });

  it("routes log / mark phrases to the habit command (not capture or navigation)", () => {
    const cmds = buildCommands(DEFAULT_APPS);
    for (const text of ["log 10 more pushups", "log pushups 20 on monday", "log pushups 5", "Mark multivitamins done.", "I did twenty glute squeezes", "hey CQ, mark sprints missed yesterday"]) {
      expect(interpret(text, cmds)?.command.id, text).toBe("act:log-habit");
    }
    expect(interpret("add task call the lab", cmds)?.command.id).toBe("act:capture");
    expect(interpret("open my habit tracker", cmds)?.command.id).not.toBe("act:log-habit");
  });
});

describe("habit edits", () => {
  it("cycles checkbox habits like the tracker: blank → ✓ → missed → blank", () => {
    const [blank] = liveToHabits([rec(1, "v", "check")]);
    const [on] = liveToHabits([rec(1, "v", "check", { [TODAY]: 1 })]);
    const [miss] = liveToHabits([rec(1, "v", "check", { [TODAY]: 0 }, { [TODAY]: true })]);
    expect(nextCheckEdit(blank, TODAY)).toEqual({ value: 1 });
    expect(nextCheckEdit(on, TODAY)).toEqual({ missed: true });
    expect(nextCheckEdit(miss, TODAY)).toEqual({ clear: true });
  });

  it("quick-add sums onto the day (missed days start from zero)", () => {
    const [h] = liveToHabits([rec(1, "p", "number", { a: 7, b: 0 }, { b: true })]);
    expect(addToDay(h, "a", 5)).toEqual({ value: 12 });
    expect(addToDay(h, "b", 5)).toEqual({ value: 5 });
    expect(addToDay(h, "c", 1)).toEqual({ value: 1 });
    expect(addToDay(liveToHabits([rec(2, "w", "measure", { a: 0.1 })])[0], "a", 0.2)).toEqual({ value: 0.3 });
  });

  it("defaults the tracker profile to CQ", () => {
    expect(habitProfile(undefined)).toBe("CQ");
    expect(habitProfile("  ")).toBe("CQ");
    expect(habitProfile(" TQ ")).toBe("TQ");
  });

  it("applies an edit to one day without touching others", () => {
    const r = rec(1, "p", "number", { a: 3, b: 4 }, { c: true });
    expect(applyEdit(r, "a", { value: 9 }).values).toEqual({ a: 9, b: 4 });
    expect(applyEdit(r, "b", { missed: true })).toMatchObject({ values: { a: 3, b: 0 }, missed: { b: true, c: true } });
    expect(applyEdit(r, "c", { clear: true }).missed).toEqual({});
    expect(r.values).toEqual({ a: 3, b: 4 }); // original untouched
  });
});
