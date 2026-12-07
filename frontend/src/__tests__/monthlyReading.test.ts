import { describe, expect, it } from "vitest";
import { monthKey, readingDue, readingHref, readingTitle } from "../core/monthlyReading";
import { buildCommands, interpret } from "../core/commands";
import { DEFAULT_APPS } from "../data/apps";

const DEC = new Date(2026, 11, 6);
const JAN = new Date(2027, 0, 1);
const r = { title: "Monthly Motivation", source: "Monthly_Motivation.pdf" };

describe("monthly reading", () => {
  it("is due each month until opened", () => {
    expect(monthKey(DEC)).toBe("2026-12");
    expect(readingDue(r, DEC)).toBe(true);
    expect(readingDue({ ...r, readMonth: "2026-12" }, DEC)).toBe(false);
    expect(readingDue({ ...r, readMonth: "2026-12" }, JAN)).toBe(true); // comes back on the 1st
    expect(readingDue(undefined, DEC)).toBe(false);
    expect(readingDue({ title: "x", source: "  " }, DEC)).toBe(false);
  });

  it("serves private files from the backend and links as-is", () => {
    expect(readingHref(r, "")).toBe("/api/reading/Monthly_Motivation.pdf");
    expect(readingHref({ title: "", source: "My Reading.pdf" }, "http://pc:8000")).toBe("http://pc:8000/api/reading/My%20Reading.pdf");
    expect(readingHref({ title: "", source: "https://example.org/a.pdf" }, "")).toBe("https://example.org/a.pdf");
    expect(readingTitle({ title: " ", source: "a" })).toBe("Monthly reading");
  });

  it("opens by voice / palette", () => {
    const cmds = buildCommands(DEFAULT_APPS);
    for (const t of ["open monthly motivation", "show my monthly motivation", "monthly reading"]) {
      expect(interpret(t, cmds)?.command.id, t).toBe("act:monthly-reading");
    }
  });
});
