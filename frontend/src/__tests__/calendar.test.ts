import { describe, expect, it } from "vitest";
import { addMinutes, buildAgenda, googleEventUrl, type CalendarItem } from "../core/calendar";
import type { Task } from "../core/types";

const t = (id: string, x: Partial<Task> = {}): Task => ({ id, title: id, status: "next", createdAt: "2026-12-01T00:00:00Z", source: "user", ...x });
const item = (title: string, x: Partial<CalendarItem>): CalendarItem => ({ uid: title, title, day: "2026-12-15", source: "test", ...x });
const today = "2026-12-15";

describe("buildAgenda", () => {
  const a = buildAgenda([
    t("late", { doOn: "2026-12-14" }), t("missed", { due: "2026-12-10" }), t("done", { doOn: today, status: "done" }),
    t("anytime", { doOn: today }), t("3pm", { doOn: today, doAt: "15:00" }), t("9am", { doOn: today, doAt: "09:00" }),
    t("due thu", { due: "2026-12-17" }), t("back fri", { status: "scheduled", deferUntil: "2026-12-18" }),
    t("next year", { doOn: "2027-02-01" }), t("loose"),
  ], [item("shift", { start: "07:00", end: "17:00" }), item("ICU", { day: "2026-12-14", lastDay: "2026-12-16" })], today, 7);

  it("puts what slipped first, oldest first", () => expect(a.overdue.map((x) => x.id)).toEqual(["missed", "late"]));
  it("orders a day by time, untimed last, with shifts and multi-day blocks", () => {
    expect(a.days[0]).toMatchObject({ day: today });
    expect(a.days[0].tasks.map((x) => x.id)).toEqual(["9am", "3pm", "anytime"]);
    expect(a.days[0].items.map((x) => x.title)).toEqual(["ICU", "shift"]);
  });
  it("skips empty days, lists a multi-day block once, and shows deadlines and returning tasks on theirs", () => {
    expect(a.days.map((d) => d.day)).toEqual([today, "2026-12-17", "2026-12-18"]);
    expect(a.days[1].deadlines.map((x) => x.id)).toEqual(["due thu"]);
    expect(a.days[2].tasks.map((x) => x.id)).toEqual(["back fri"]);
  });
  it("keeps far-off tasks under later, and undated ones out", () => expect(a.later.map((x) => x.id)).toEqual(["next year"]));
});

describe("googleEventUrl", () => {
  const params = (x: Partial<Task>) => Object.fromEntries(new URL(googleEventUrl(t("call lab", x))!).searchParams);
  it("fills in a timed, repeating event in the task's time zone", () => {
    expect(params({ doOn: "2026-12-16", doAt: "23:45", minutes: 30, zone: "America/New_York", repeat: "FREQ=DAILY", notes: "ask & tell" })).toEqual({
      action: "TEMPLATE", text: "call lab", dates: "20261216T234500/20261217T001500", ctz: "America/New_York", recur: "RRULE:FREQ=DAILY", details: "ask & tell",
    });
  });
  it("makes an all-day event without a time, and nothing without a day", () => {
    expect(params({ doOn: "2026-12-31" }).dates).toBe("20261231/20270101");
    expect(googleEventUrl(t("loose"))).toBeNull();
  });
  it("carries minutes over midnight", () => expect(addMinutes("23:45", 30)).toEqual(["00:15", 1]));
});
