import { describe, expect, it } from "vitest";
import { bookBadge, coverColor, coverLines, filterBooks, sourceLabel, type Book } from "../core/books";

const mk = (id: string, title: string, shelf: string, kind: Book["kind"] = "book"): Book =>
  ({ id, title, shelf, kind, url: `https://www-clinicalkey-com.proxy.example.edu/#!/browse/book/${id}`, addedAt: "2026-12-01" });

describe("books", () => {
  const books = [mk("a", "Ferri's Clinical Advisor 2027", "Reference"), mk("b", "Point-of-Care Ultrasound", "Ultrasound"),
    mk("c", "Conn's Current Therapy 2026", "Reference"), mk("d", "Joints", "Saved chapters", "chapter"), mk("e", "Browse Family Medicine", "", "link")];

  it("leaves header links out of the list", () => {
    expect(filterBooks(books, "", {}).map((b) => b.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("searches title and shelf", () => {
    expect(filterBooks(books, "ultra", {}).map((b) => b.id)).toEqual(["b"]);
    expect(filterBooks(books, "conn", {}).map((b) => b.id)).toEqual(["c"]);
  });
  it("badges chapters and edition years", () => {
    expect(bookBadge(books[0])).toBe("2027");
    expect(bookBadge(books[1])).toBeNull();
    expect(bookBadge(books[3])).toBe("Chapter");
  });
  it("draws stable covers from the title", () => {
    expect(coverColor("Joints")).toBe(coverColor("Joints"));
    expect(coverLines("Urgent Care Dermatology: Symptom-Based Diagnosis")).toEqual({ main: "Urgent Care Dermatology", sub: "Symptom-Based Diagnosis" });
    expect(sourceLabel(books[0].url)).toBe("ClinicalKey");
    expect(sourceLabel("not a url")).toBe("");
  });
});

describe("book links", () => {
  it("accepts web links and CQ OS backend paths only", async () => {
    const { isBookUrl, bookHref } = await import("../core/books");
    expect(isBookUrl("http://home-nas:13378/audiobookshelf/")).toBe(true);
    expect(isBookUrl("/api/local/library/")).toBe(true);
    expect(isBookUrl("file://home-nas/homes/x")).toBe(false);
    expect(isBookUrl("javascript:alert(1)")).toBe(false);
    expect(bookHref("/api/local/library/", "http://127.0.0.1:8000")).toBe("http://127.0.0.1:8000/api/local/library/");
    expect(bookHref("https://example.org/a", "http://x")).toBe("https://example.org/a");
  });
});

describe("reading list and books", () => {
  it("drops links that are on the Books shelf, on import and from the list", async () => {
    const { mergeChromeItems } = await import("../core/readingList");
    const book = "https://ck.example/#!/browse/book/1";
    const existing = [{ id: "rl:a", url: book, title: "Book", added: 1, read: false, source: "chrome" as const }, { id: "rl:b", url: "https://b.example/", title: "B", added: 2, read: false, source: "chrome" as const }];
    const incoming = [{ url: book, title: "Book", added: 1, read: false, profile: "P" }, { url: "https://b.example/", title: "B", added: 2, read: false, profile: "P" }, { url: "https://c.example/", title: "C", added: 3, read: false, profile: "P" }];
    const r = mergeChromeItems(existing, incoming, new Set([book]));
    expect(r.items.map((i) => i.url).sort()).toEqual(["https://b.example/", "https://c.example/"]);
    expect(r.added).toBe(1);
  });
});

describe("NAS library shelf", () => {
  it("reads author and title from file names, and links through the backend", async () => {
    const { parseBookFile, nasBooks, sourceLabel, NAS_SHELF } = await import("../core/books");
    expect(parseBookFile("Bland, Martin - An Introduction to Medical Sta (2015).pdf")).toEqual({ title: "An Introduction to Medical Sta (2015)", author: "Bland, Martin" });
    expect(parseBookFile("Ahrens - How to Take Smart Notes.pdf")).toEqual({ title: "How to Take Smart Notes", author: "Ahrens" });
    expect(parseBookFile("Kubben et al. - Fundamentals of Clinical Data Science (2019).pdf").author).toBe("Kubben et al.");
    expect(parseBookFile("The ONE Thing.pdf")).toEqual({ title: "The ONE Thing" });
    expect(parseBookFile("McGee-Evidence-Based-Physical-Diagnosis-6e.pdf")).toEqual({ title: "McGee Evidence Based Physical Diagnosis 6e" });
    expect(parseBookFile("Goldman L., Cooney K. Goldman-Cecil Medicine 27ed 2024.pdf")).toEqual({ title: "Goldman-Cecil Medicine 27ed 2024", author: "Goldman L., Cooney K." });
    expect(parseBookFile("Kim G. The Unicorn Project. A Novel about Developers,...2019.pdf").title).toBe("The Unicorn Project. A Novel about Developers,...2019");
    expect(parseBookFile("Good Writing by Marc H. Raibert January 1985.pdf").author).toBeUndefined();
    expect(parseBookFile("AMA - Abbreviations.pdf")).toEqual({ title: "AMA - Abbreviations" });
    const [b] = nasBooks({ files: [{ name: "Pro Git.pdf", size: 1, modified: 1_700_000_000 }] });
    expect(b).toMatchObject({ title: "Pro Git", shelf: NAS_SHELF, url: "/api/local/library/Pro%20Git.pdf", cover: "/api/cover/library/Pro%20Git.pdf?v=2", fixed: true });
    expect(sourceLabel(b.url)).toBe("NAS");
  });
});

describe("library shelves", () => {
  it("fills Favorites with starred books, last opened first", async () => {
    const { favoriteBooks } = await import("../core/books");
    const lib: Book[] = [
      { ...mk("a", "Alpha", "Reference"), favorite: true, openCount: 2, lastOpened: "2026-12-10T10:00:00Z", addedAt: "2026-11-01" },
      { ...mk("b", "Beta", "Reference"), openCount: 7, lastOpened: "2026-12-12T10:00:00Z", addedAt: "2026-12-05" },
      { ...mk("c", "Gamma", "Ultrasound"), favorite: true, addedAt: "2026-12-07" },
      mk("d", "Delta", "Ultrasound"),
      { ...mk("e", "Browse", "", "link"), favorite: true, openCount: 99, lastOpened: "2026-12-13T00:00:00Z" },
    ];
    expect(favoriteBooks(lib).map((b) => b.id)).toEqual(["a", "c"]);
    expect(favoriteBooks(lib, 1).map((b) => b.id)).toEqual(["a"]);
  });

  it("records opens on a book or a folder book's notes", async () => {
    const { recordOpen } = await import("../core/books");
    const now = new Date("2026-12-14T08:00:00Z");
    expect(recordOpen(mk("a", "A", "R"), now)).toMatchObject({ openCount: 1, lastOpened: "2026-12-14T08:00:00.000Z" });
    expect(recordOpen({ openCount: 4 }, now).openCount).toBe(5);
  });

  it("keeps favorites, opens and tags for NAS files across rescans", async () => {
    const { nasBooks } = await import("../core/books");
    const [b] = nasBooks({ files: [{ name: "Pro Git.pdf", size: 1, modified: 1 }], meta: { "nas:Pro Git.pdf": { favorite: true, openCount: 3, tags: ["Code"] } } });
    expect(b).toMatchObject({ id: "nas:Pro Git.pdf", favorite: true, openCount: 3, tags: ["Code"], fixed: true });
  });
});

describe("library tags and filters", () => {
  const lib: Book[] = [
    { ...mk("a", "Ferri's Clinical Advisor 2027", "Reference"), favorite: true, openCount: 1, tags: ["Clinic"] },
    { ...mk("b", "Point-of-Care Ultrasound", "Ultrasound"), tags: ["Clinic", "Boards"] },
    mk("c", "Kliegman R. Nelson Textbook of Pediatrics 22ed 2024", "Reference"),
    mk("d", "Joints", "Saved chapters", "chapter"),
    { id: "n", title: "Petrucci (10th ed., 2011)", url: "/api/local/library/p.pdf", shelf: "NAS Library", kind: "book", fixed: true, addedAt: "2026-01-01" },
  ];

  it("tags each book by status, format, source, edition and the user's own tags", async () => {
    const { tagsOf } = await import("../core/books");
    expect(tagsOf(lib[0]).map((t) => t.key)).toEqual(["Status:Favorite", "Status:Opened", "Format:Book", "Source:ClinicalKey", "Edition:2025 or later", "Tags:Clinic"]);
    expect(tagsOf(lib[3]).map((t) => t.key)).toContain("Format:Chapter");
    expect(tagsOf(lib[4]).map((t) => t.key)).toEqual(expect.arrayContaining(["Source:NAS", "Edition:2010–2019", "Status:Not opened yet"]));
  });

  it("builds sidebar groups with counts and editions newest first, without collections", async () => {
    const { tagIndex } = await import("../core/books");
    const idx = tagIndex(lib);
    expect(idx.map((g) => g.group)).toEqual(["Status", "Format", "Source", "Edition", "Tags"]);
    expect(idx.find((g) => g.group === "Edition")!.tags.map((t) => t.label)).toEqual(["2025 or later", "2020–2024", "2010–2019", "No year"]);
    expect(idx.find((g) => g.group === "Tags")!.tags.map((t) => [t.label, t.count])).toEqual([["Clinic", 2], ["Boards", 1]]);
    expect(new Set(idx.find((g) => g.group === "Tags")!.tags.map((t) => t.color)).size).toBe(2);
  });

  it("cycles a chip through include, exclude and off", async () => {
    const { cycleFilter } = await import("../core/books");
    const one = cycleFilter({}, "Tags:Clinic");
    expect(one).toEqual({ "Tags:Clinic": "in" });
    const two = cycleFilter(one, "Tags:Clinic");
    expect(two).toEqual({ "Tags:Clinic": "out" });
    expect(cycleFilter(two, "Tags:Clinic")).toEqual({});
    expect(one).toEqual({ "Tags:Clinic": "in" });
  });

  it("ORs includes within a group, ANDs across groups, and drops anything excluded", async () => {
    const { filterBooks } = await import("../core/books");
    const ids = (q: string, f: Record<string, "in" | "out">) => filterBooks(lib, q, f).map((b) => b.id);
    expect(ids("", {})).toEqual(["a", "b", "c", "d", "n"]);
    expect(ids("", { "Tags:Clinic": "in", "Tags:Boards": "in" })).toEqual(["a", "b"]);
    expect(ids("", { "Status:Favorite": "in", "Tags:Clinic": "in" })).toEqual(["a"]);
    expect(ids("", { "Tags:Clinic": "out" })).toEqual(["c", "d", "n"]);
    expect(ids("", { "Source:ClinicalKey": "in", "Format:Chapter": "out" })).toEqual(["a", "b", "c"]);
    expect(ids("boards", {})).toEqual(["b"]);
    expect(ids("ferri", { "Tags:Clinic": "out" })).toEqual([]);
  });

  it("reads tags typed into the editor and colours chips stably", async () => {
    const { parseTags, tagColor, editionYear } = await import("../core/books");
    expect(parseTags(" Clinic, Boards ,, Clinic ")).toEqual(["Clinic", "Boards"]);
    expect(tagColor({ key: "Tags:Clinic", group: "Tags", label: "Clinic" })).toBe(tagColor({ key: "Tags:Clinic", group: "Tags", label: "Clinic" }));
    expect(editionYear("General Chemistry (10th ed., 2011)")).toBe(2011);
    expect(editionYear("Nelson 2-Volume Set 22ed 2024")).toBe(2024);
    expect(editionYear("Joints")).toBeNull();
  });
});

describe("cover sources", () => {
  it("uses the book's own cover, else looks link-only books up by title; chapters, demo and NAS books need their own", async () => {
    const { coverSrc } = await import("../core/books");
    expect(coverSrc({ ...mk("a", "Ferri's Clinical Advisor 2027", "Reference"), cover: " https://x/c.jpg " })).toBe("https://x/c.jpg");
    expect(coverSrc(mk("a", "Ferri's Clinical Advisor 2027", "Reference"))).toBe("/api/cover-lookup?title=Ferri%27s+Clinical+Advisor+2027");
    expect(coverSrc({ ...mk("b", "Textbook", "R"), author: "Swartz" })).toBe("/api/cover-lookup?title=Textbook&author=Swartz");
    expect(coverSrc(mk("c", "Joints", "Saved chapters", "chapter"))).toBeUndefined();
    expect(coverSrc({ ...mk("d", "Demo", "R"), mock: true })).toBeUndefined();
    expect(coverSrc({ ...mk("e", "Pro Git", "NAS Library"), fixed: true })).toBeUndefined();
  });
});

import { sortBooks } from "../core/books";

describe("sortBooks", () => {
  const mk = (id: string, title: string, extra: Partial<Book> = {}): Book => ({ id, title, url: "", shelf: "S", kind: "book", addedAt: "2026-01-01", ...extra });
  const bs = [mk("a", "The Zebra", { openCount: 1, addedAt: "2026-03-01" }), mk("b", "apple", { favorite: true, author: "Zed" }), mk("c", "Mango", { openCount: 5, author: "Amy", lastOpened: "2026-12-01" })];
  const ids = (s: Parameters<typeof sortBooks>[1]) => sortBooks(bs, s).map((b) => b.id).join("");
  it("orders by each option", () => {
    expect(ids("title")).toBe("bca"); // "The" is ignored
    expect(ids("author")).toBe("cba");
    expect(ids("added")).toBe("abc");
    expect(ids("most")).toBe("cab");
    expect(ids("opened")[0]).toBe("c");
    expect(ids("favorites")[0]).toBe("b");
  });
});

describe("library layout", () => {
  it("repairs saved cover sizes", async () => {
    const { coverSizes } = await import("../core/books");
    expect(coverSizes(null)).toEqual({ grid: 150, compact: 100 });
    expect(coverSizes({ grid: 9999, compact: "x" })).toEqual({ grid: 260, compact: 100 });
  });
  it("recognises only the NAS folder itself as the NAS shelf's link", async () => {
    const { isNasFolderLink } = await import("../core/books");
    expect(isNasFolderLink("/api/local/library/")).toBe(true);
    expect(isNasFolderLink("/api/local/library/Pro%20Git.pdf")).toBe(false);
    expect(isNasFolderLink("http://home-nas:13378/audiobookshelf/library/x")).toBe(false);
  });
});
