import { describe, expect, it } from "vitest";
import type { ResidencyEvent } from "../apps/comms/Residency";
import { blockRuns, categoryOf, dayItems, dayRanges, flipWeekday, nowAndNext, offDays, rotationDays, splitYear, weekBars, weeks } from "../apps/comms/blockScheduleData";

const block = (title: string, start: string, endExcl: string): ResidencyEvent => ({ uid: `${title}-${start}`, title, start, end: endExcl, allDay: true, source: "New Innovations" });

const events: ResidencyEvent[] = [
  block("Inpatient Medicine", "2026-11-16", "2026-12-14"),
  block("Family Medicine Rotation", "2026-12-14", "2027-01-11"),
  block("Outpatient Pediatrics", "2027-02-08", "2027-03-08"),
  block("Night Float", "2027-02-15", "2027-02-22"),
  block("Paid Time Off", "2026-12-21", "2026-12-22"),
  block("Paid Time Off", "2026-12-22", "2026-12-23"),
  { uid: "p1", title: "Paid Time Off", start: "2027-01-05T00:00:00", end: "2027-01-06T00:00:00", source: "New Innovations" },
  { uid: "h1", title: "Holiday PM", start: "2027-01-05T13:00:00", end: "2027-01-05T17:00:00", source: "New Innovations" },
  { uid: "r1", title: "Rounds", start: "2026-12-01T12:00:00Z", end: "2026-12-01T16:00:00Z", source: "New Innovations", location: "TMH" },
];

describe("block schedule", () => {
  it("groups rotation names into colour families", () => {
    expect(categoryOf("Inpatient Medicine")).toBe("inpt");
    expect(categoryOf("Outpatient Pediatrics")).toBe("peds");
    expect(categoryOf("Obstetrics")).toBe("ob");
    expect(categoryOf("Community Medicine")).toBe("fm");
    expect(categoryOf("Night Float")).toBe("nights");
    expect(categoryOf("Elective - Radiology")).toBe("elective");
    expect(categoryOf("Paid Time Off")).toBe("off");
    expect(categoryOf("Off")).toBe("off");
  });

  it("builds blocks; a Night Float week splits the month it sits in; gaps stay gaps", () => {
    const b = blockRuns(rotationDays(events));
    expect(b.map((x) => [x.title, x.start, x.end])).toEqual([
      ["Inpatient Medicine", "2026-11-16", "2026-12-13"],
      ["Family Medicine Rotation", "2026-12-14", "2027-01-10"],
      ["Outpatient Pediatrics", "2027-02-08", "2027-02-14"],
      ["Night Float", "2027-02-15", "2027-02-21"],
      ["Outpatient Pediatrics", "2027-02-22", "2027-03-07"],
    ]);
    expect(b.map((x) => x.n)).toEqual([1, 2, 3, 4, 5]);
    expect(flipWeekday(b)).toBe(1); // Mondays
    expect(splitYear(b).flat()).toHaveLength(5);
  });

  it("finds time off, now and next", () => {
    const off = offDays(events);
    expect(dayRanges(off.keys())).toEqual([{ start: "2026-12-21", end: "2026-12-22" }, { start: "2027-01-05", end: "2027-01-05" }]);
    const b = blockRuns(rotationDays(events));
    const nn = nowAndNext(b, "2026-12-11");
    expect(nn.now?.block.title).toBe("Inpatient Medicine");
    expect(nn.now?.dayN).toBe(26);
    expect(nn.next?.inDays).toBe(3);
  });

  it("puts shifts and CQ OS events on their day, marking mock ones", () => {
    const items = dayItems(events, [{ id: "e1", title: "Dentist", start: "2026-12-01T20:00:00", end: "2026-12-01T21:00:00", calendar: "Personal", source: "mock" }]);
    const day = items.get("2026-12-01")!;
    expect(day.map((d) => d.title)).toEqual(["Rounds", "Dentist"]);
    expect(day[1]).toMatchObject({ source: "CQ OS", mock: true });
    expect(items.has("2026-12-21")).toBe(false);
    expect(items.get("2027-01-05")!.map((d) => d.title)).toEqual(["Holiday PM"]); // timed PTO is a day off, not a shift
  });

  it("lays out Sunday-start weeks with rotation bars", () => {
    const w = weeks("2026-12-09", "2026-12-20");
    expect(w[0][0]).toBe("2026-12-06");
    expect(w).toHaveLength(3);
    const bars = weekBars(w[1], rotationDays(events));
    expect(bars.map((x) => [x.title, x.s, x.e])).toEqual([["Inpatient Medicine", 0, 1], ["Family Medicine Rotation", 1, 7]]);
  });
});
