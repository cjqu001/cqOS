import { describe, expect, it } from "vitest";
import { outsideProjects } from "../core/taskScope";
import type { Task } from "../core/types";

const t = (id: string, projectId?: string): Task => ({ id, title: id, status: "next", createdAt: "2026-01-01", ...(projectId ? { projectId } : {}) } as Task);

describe("outsideProjects", () => {
  it("keeps only tasks with no project, or whose project is gone", () => {
    const out = outsideProjects([t("a"), t("b", "p1"), t("c", "gone")], [{ id: "p1" }]);
    expect(out.map((x) => x.id)).toEqual(["a", "c"]);
  });
});

import { parseDump, serializeDump } from "../apps/projects/MindDumpPanel";

describe("Tasks-list notes", () => {
  it("reads indented lines under an item as its notes and writes them back", () => {
    const md = "- [ ] call lab\n  ask for CBC\n  fax 555\n- [ ] next";
    const lines = parseDump(md);
    expect(lines[0]).toMatchObject({ text: "call lab", notes: "ask for CBC\nfax 555" });
    expect(lines).toHaveLength(2);
    expect(serializeDump(lines)).toBe(md);
  });
  it("still reads indented bullets as items", () => {
    expect(parseDump("- [ ] a\n  - [ ] b")).toHaveLength(2);
  });
});

import { sideWindowFeatures } from "../core/sideWindow";

describe("sideWindowFeatures", () => {
  it("docks a 40%-wide full-height window on the right edge", () => {
    expect(sideWindowFeatures({ availLeft: 0, availTop: 0, availWidth: 2560, availHeight: 1400 })).toBe("popup=yes,width=1024,height=1400,left=1536,top=0");
    expect(sideWindowFeatures({ availWidth: 1000, availHeight: 800 })).toContain("width=480");
  });
});
