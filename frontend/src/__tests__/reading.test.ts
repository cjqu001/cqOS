import { describe, expect, it } from "vitest";
import { filterReading, hostOf, mergeChromeItems, newReadingItem, readingId, readingPanelItems, setRead, type ReadingItem } from "../core/readingList";
import { doneToday } from "../apps/projects/ProjectLog";
import type { Task } from "../core/types";

const item = (url: string, p: Partial<ReadingItem> = {}): ReadingItem => ({ id: readingId(url), url, title: url, added: 1, read: false, source: "chrome", ...p });

describe("reading list merge", () => {
  it("adds new Chrome entries newest first", () => {
    const r = mergeChromeItems([], [
      { url: "https://a.test/", title: "A", added: 10, read: false, profile: "Me" },
      { url: "https://b.test/", title: "B", added: 20, read: true, profile: "Me" },
    ]);
    expect(r.added).toBe(2);
    expect(r.items.map((i) => i.title)).toEqual(["B", "A"]);
    expect(r.items[0]).toMatchObject({ read: true, source: "chrome", profile: "Me" });
  });

  it("keeps local read/archive state and refreshes titles", () => {
    const r = mergeChromeItems([item("https://a.test/", { read: true, archived: true, title: "old" })], [{ url: "https://a.test/", title: "New title", added: 1, read: false, profile: "Me" }]);
    expect(r.added).toBe(0);
    expect(r.items[0]).toMatchObject({ title: "New title", read: true, archived: true });
  });

  it("flags entries removed in Chrome instead of deleting them, and leaves manual ones alone", () => {
    const r = mergeChromeItems([item("https://gone.test/"), item("https://mine.test/", { source: "manual" })], []);
    expect(r.items.find((i) => i.url === "https://gone.test/")?.goneFromChrome).toBe(true);
    expect(r.items.find((i) => i.url === "https://mine.test/")?.goneFromChrome).toBeUndefined();
  });

  it("clears the flag when an entry comes back", () => {
    const r = mergeChromeItems([item("https://x.test/", { goneFromChrome: true })], [{ url: "https://x.test/", title: "X", added: 1, read: false, profile: "Me" }]);
    expect(r.items[0].goneFromChrome).toBeUndefined();
  });

  it("filters by state and text", () => {
    const list = [item("https://a.test/", { title: "Alpha" }), item("https://b.test/", { read: true, title: "Beta" }), item("https://c.test/", { archived: true })];
    expect(filterReading(list, "unread", "").map((i) => i.title)).toEqual(["Alpha"]);
    expect(filterReading(list, "read", "").map((i) => i.title)).toEqual(["Beta"]);
    expect(filterReading(list, "all", "")).toHaveLength(2);
    expect(filterReading(list, "archived", "")).toHaveLength(1);
    expect(filterReading(list, "all", "bet")).toHaveLength(1);
  });

  it("hostOf strips www and survives junk", () => {
    expect(hostOf("https://www.example.com/x")).toBe("example.com");
    expect(hostOf("not a url")).toBe("not a url");
  });
});

describe("project rapid log", () => {
  it("keeps today's finished tasks on the card for one-click undo", () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 86_400_000);
    const tasks = [
      { id: "1", title: "a", status: "done", projectId: "p", createdAt: "", completedAt: now.toISOString(), source: "user" },
      { id: "2", title: "b", status: "done", projectId: "p", createdAt: "", completedAt: yesterday.toISOString(), source: "user" },
      { id: "3", title: "c", status: "next", projectId: "p", createdAt: "", source: "user" },
    ] as Task[];
    expect(doneToday("p", tasks).map((t) => t.id)).toEqual(["1"]);
  });
});

describe("reading list panel on Projects", () => {
  const day = new Date("2026-12-09T15:00:00");
  const at = (h: number) => new Date(`2026-12-09T${String(h).padStart(2, "0")}:00:00`).getTime();
  const item = (id: string, extra: Partial<ReadingItem> = {}): ReadingItem => ({ id, url: `https://x.org/${id}`, title: id, added: 0, read: false, source: "chrome", ...extra });

  it("lists unread newest first, then today's reads, and leaves out archived and older reads", () => {
    const items = [
      item("old", { added: 1 }), item("new", { added: 5 }),
      item("readNow", { read: true, readAt: at(14) }), item("readEarlier", { read: true, readAt: at(9) }),
      item("readYesterday", { read: true, readAt: at(9) - 86_400_000 }), item("readInChrome", { read: true }),
      item("shelved", { archived: true }),
    ];
    const { unread, readToday } = readingPanelItems(items, "", day);
    expect(unread.map((i) => i.id)).toEqual(["new", "old"]);
    expect(readToday.map((i) => i.id)).toEqual(["readNow", "readEarlier"]);
    expect(readingPanelItems(items, "OLD", day).unread.map((i) => i.id)).toEqual(["old"]);
  });

  it("stamps when an item is read and clears it on undo", () => {
    const r = setRead(item("a"), true, 42);
    expect(r).toMatchObject({ read: true, readAt: 42 });
    expect(setRead(r, false).readAt).toBeUndefined();
  });

  it("adds a typed link with https, refusing junk and duplicates", () => {
    expect(newReadingItem("example.org/post", [], 7).item).toMatchObject({ url: "https://example.org/post", title: "example.org", added: 7, read: false, source: "manual" });
    expect(newReadingItem("https://x.org/a", [item("a")]).error).toMatch(/Already/);
    expect(newReadingItem("https://", []).error).toBeTruthy();
    expect(newReadingItem("   ", [])).toEqual({});
  });
});
