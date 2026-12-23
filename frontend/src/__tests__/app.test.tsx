import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { store } from "../core/store";
import { ROUTES } from "../core/commands";

beforeEach(() => {
  store._resetMemory();
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, onchange: null, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
  }
});

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><App /></MemoryRouter>);
}

describe("app shell", () => {
  it("renders the dashboard with priorities in the required order", () => {
    renderAt("/today");
    const text = screen.getByRole("main").textContent ?? "";
    const iHabits = text.indexOf("Habits");
    const iWork = text.indexOf("Work to do");
    const iImportant = text.indexOf("Important");
    expect(iHabits).toBeGreaterThanOrEqual(0);
    expect(iHabits).toBeLessThan(iWork);
    expect(iWork).toBeLessThan(iImportant);
  });

  it.each(ROUTES.map((r) => [r.path, r.title]))("route %s renders", (path) => {
    renderAt(path);
    expect(screen.getByRole("main").textContent!.length).toBeGreaterThan(40);
  });

  it("completes a task from the dashboard", () => {
    renderAt("/today");
    const before = store.get("tasks").filter((t) => t.status === "done").length;
    fireEvent.click(screen.getByRole("button", { name: /Complete “Sign and return chart-audit attestation”/ }));
    expect(store.get("tasks").filter((t) => t.status === "done").length).toBe(before + 1);
  });

  it("adds an application through the launcher UI", () => {
    renderAt("/launcher?manage=1");
    fireEvent.click(screen.getByRole("button", { name: /Add application/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByPlaceholderText("e.g. Jellyfin"), { target: { value: "Paperless" } });
    fireEvent.change(within(dialog).getByPlaceholderText(/https:\/\/jellyfin/), { target: { value: "http://nas.local:8000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add application" }));
    expect(store.get("apps").some((a) => a.name === "Paperless" && a.url === "http://nas.local:8000")).toBe(true);
  });

  it("captures to the GTD inbox via the typed command fallback", () => {
    renderAt("/voice");
    const input = screen.getByLabelText("Typed command");
    fireEvent.change(input, { target: { value: "add task buy printer toner" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(store.get("tasks").some((t) => t.title === "buy printer toner" && t.status === "inbox")).toBe(true);
  });
});

describe("infrastructure page", () => {
  it("shows the example as mock, rejects a broken inventory and saves a valid one", () => {
    renderAt("/infra");
    expect(screen.getByText("Mock")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Jellyfin/ }));
    expect(screen.getAllByText(/8096/).length).toBeGreaterThan(0);

    fireEvent.click(within(screen.getByRole("group", { name: "View" })).getByRole("button", { name: /Edit/ }));
    const box = screen.getByRole("textbox", { name: /inventory JSON/ });
    fireEvent.change(box, { target: { value: JSON.stringify({ networks: [], hosts: [{ id: "h", name: "H", networks: ["x"] }], services: [], projects: [] }) } });
    fireEvent.click(screen.getByRole("button", { name: /Save inventory/ }));
    expect(screen.getByRole("alert").textContent).toContain('network "x"');
    expect(store.get("infra").mock).toBe(true);

    fireEvent.change(box, { target: { value: JSON.stringify({ networks: [{ id: "lan", name: "Home", kind: "lan" }], hosts: [{ id: "h", name: "Box", kind: "server", networks: ["lan"] }], services: [{ id: "s", name: "Grafana", host: "h", kind: "self-hosted", port: 3000 }], projects: [] }) } });
    fireEvent.click(screen.getByRole("button", { name: /Save inventory/ }));
    expect(store.get("infra").mock).toBe(false);
    expect(screen.queryByText("Mock")).toBeNull();
    expect(screen.getByRole("button", { name: /Grafana/ })).toBeTruthy();
  });
});

describe("task notes and the top-bar Mind dump", () => {
  it("opens notes under a card task when its title is clicked and saves them on blur", () => {
    renderAt("/projects?view=log");
    const p = store.get("projects").find((x) => x.status === "active" && store.get("tasks").some((t) => t.projectId === x.id && t.status !== "done" && t.status !== "inbox") && !x.card?.collapsed)!;
    const t = store.get("tasks").find((x) => x.projectId === p.id && x.status !== "done" && x.status !== "inbox")!;
    const card = screen.getByRole("article", { name: p.name });
    fireEvent.click(within(card).getByRole("button", { name: t.title }));
    const notes = within(card).getByRole("textbox", { name: `Notes for “${t.title}”` });
    expect(document.activeElement).toBe(notes);
    fireEvent.change(notes, { target: { value: "Call Dr. Lee first" } });
    fireEvent.blur(notes);
    expect(store.get("tasks").find((x) => x.id === t.id)!.notes).toBe("Call Dr. Lee first");
  });

  it("opens notes in place on the Tasks page instead of a dialog", () => {
    renderAt("/tasks");
    const row = document.querySelector(".task-row")!;
    const title = row.querySelector(".task-title") as HTMLButtonElement;
    const name = title.textContent!;
    fireEvent.click(title);
    const details = within(row as HTMLElement).getByPlaceholderText("Details");
    expect(screen.queryByRole("dialog")).toBeNull();
    // The title is editable in place too (Shift+Tab from Details lands on it).
    const input = within(row as HTMLElement).getByRole("textbox", { name: `Title of “${name}”` });
    fireEvent.change(input, { target: { value: `${name} (edited)` } });
    fireEvent.blur(input, { relatedTarget: details });
    expect(store.get("tasks").some((x) => x.title === `${name} (edited)`)).toBe(true);
    // Clicking away closes title and Details.
    fireEvent.blur(details, { relatedTarget: document.body });
    expect((row as HTMLElement).querySelector("textarea")).toBeNull();
  });

  it("shows only “…” for a task with details, and Tab on the title opens them", () => {
    store.set("tasks", (ts) => [
      { id: "t-d", title: "resume", notes: "https://example.com/resume.md", status: "next", createdAt: "2026-12-01T00:00:00Z", source: "user" },
      { id: "t-n", title: "return glasses", status: "next", createdAt: "2026-12-01T00:00:00Z", source: "user" }, ...ts]);
    renderAt("/tasks");
    const title = screen.getByRole("button", { name: "resume" });
    const row = title.closest("li")!;
    expect(row.textContent).not.toContain("example.com");
    expect(within(row).getByRole("button", { name: "Show details of “resume”" }).textContent).toBe("…");
    expect(screen.getByRole("button", { name: "return glasses" }).closest("li")!.querySelector(".task-more")).toBeNull();
    fireEvent.keyDown(title, { key: "Tab" });
    const details = within(row).getByPlaceholderText("Details") as HTMLTextAreaElement;
    expect(document.activeElement).toBe(details);
    expect(details.value).toBe("https://example.com/resume.md");
  });

  it("a new task can be given details before it is added", () => {
    renderAt("/tasks");
    fireEvent.click(within(document.querySelector(".gtasks-main") as HTMLElement).getByRole("button", { name: "Add a task" }));
    const title = screen.getByRole("textbox", { name: "Add a task to My Tasks" });
    const details = screen.getByRole("textbox", { name: "Details of the new task" });
    fireEvent.change(title, { target: { value: "Renew license" } });
    fireEvent.blur(title, { relatedTarget: details }); // Tab: still the same task
    expect(store.get("tasks").some((t) => t.title === "Renew license")).toBe(false);
    fireEvent.change(details, { target: { value: "bring photo" } });
    fireEvent.blur(details, { relatedTarget: document.body });
    expect(store.get("tasks")[0]).toMatchObject({ title: "Renew license", notes: "bring photo", status: "next" });
    expect(store.get("tasks").filter((t) => t.title === "Renew license")).toHaveLength(1);
  });

  it("the Tasks sidebar has no More section", () => {
    renderAt("/tasks");
    const nav = screen.getByRole("navigation", { name: "Task lists" });
    for (const name of [/More/, /What next/, /Waiting for/, /Deadlines/, /Scheduled/, /Someday/, /Reference/]) expect(within(nav).queryByRole("button", { name })).toBeNull();
    expect(within(nav).getByRole("button", { name: /My tasks/ })).toBeTruthy();
  });

  it("puts the project buttons in the top bar, only on the Projects page", () => {
    renderAt("/projects?view=cards");
    const bar = document.querySelector("header.topbar") as HTMLElement;
    for (const name of ["Edit layout", "Tasks", "Select", "New project"]) expect(within(bar).getByRole("button", { name })).toBeTruthy();
    expect(document.querySelector("main .proj-bar")).toBeNull();
  });

  it("opens the Mind dump from the top bar on any page", () => {
    store.set("tasks", (ts) => [{ id: "t-renew", title: "renew license", status: "next", createdAt: "2026-12-01T00:00:00Z", source: "user" }, ...ts]);
    renderAt("/launcher");
    fireEvent.click(screen.getByRole("button", { name: "Tasks list (Alt+D)" }));
    expect(screen.getByRole("button", { name: "Complete “renew license”" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Add to Tasks list" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Tasks list" }));
    expect(screen.queryByRole("complementary", { name: "Tasks list" })).toBeNull();
  });

  it("the Tasks panel is My Tasks: old note items move in, new ones land on the Tasks page", () => {
    store.set("settings", (s) => ({ ...s, mindDump: "- [ ] Testing\n  call first\n- [x] repo scraping", mindDumpCollapsed: undefined }));
    renderAt("/projects?view=log");
    const dump = screen.getByRole("complementary", { name: "Tasks list" });
    // The old note's items are now real tasks with no project, notes and ticks kept; the note text is backed up.
    const moved = store.get("tasks").find((t) => t.title === "Testing")!;
    expect(moved).toMatchObject({ status: "next", notes: "call first" });
    expect(moved.projectId).toBeUndefined();
    expect(store.get("tasks").find((t) => t.title === "repo scraping")!.status).toBe("done");
    expect(store.get("settings").mindDump).toBeUndefined();
    expect(store.get("settings").mindDumpBackup).toContain("Testing");
    // Adding here adds a task the Tasks page lists.
    const box = within(dump).getByRole("textbox", { name: "Add to Tasks list" });
    fireEvent.change(box, { target: { value: "Renew license" } });
    fireEvent.submit(box.closest("form")!);
    expect(store.get("tasks")[0]).toMatchObject({ title: "Renew license", status: "next" });
    expect(within(dump).getByRole("button", { name: "Complete “Renew license”" })).toBeTruthy();
  });
});

describe("top 3 sticky note", () => {
  it("saves today's most important things, typed or dropped from a task", () => {
    store.set("settings", (st) => ({ ...st, mindDumpCollapsed: undefined, top3: undefined }));
    renderAt("/tasks");
    const note = screen.getByRole("region", { name: "Today's top 3" });
    const first = within(note).getByRole("textbox", { name: "Most important thing 1" });
    fireEvent.change(first, { target: { value: "Present morning report" } });
    fireEvent.blur(first);
    expect(store.get("settings").top3?.items[0]).toBe("Present morning report");
    fireEvent.click(within(note).getByRole("button", { name: "Mark 1 done" }));
    expect(store.get("settings").top3?.done?.[0]).toBe(true);
    const slot = within(note).getByRole("textbox", { name: "Most important thing 2" }).closest("li")!;
    const dt = { getData: () => "Call the lab", effectAllowed: "move", dropEffect: "" };
    fireEvent.dragOver(slot, { dataTransfer: dt });
    fireEvent.drop(slot, { dataTransfer: dt });
    expect(store.get("settings").top3?.items[1]).toBe("Call the lab");
  });
});

describe("books page", () => {
  beforeEach(() => {
    for (const k of ["view", "size", "collapsed", "sort"]) localStorage.removeItem(`cqos.books.${k}`);
    store.set("books", () => [
      { id: "b1", title: "Ferri", url: "https://example.org/1", shelf: "Reference", kind: "book", addedAt: "2026-12-01" },
      { id: "b2", title: "Library books (NAS)", url: "/api/local/library/", shelf: "Links", kind: "link", addedAt: "2026-12-01" }]);
    store.set("nasLibrary", () => ({ files: [{ name: "Pro Git.pdf", size: 1, modified: 1 }] }));
  });

  const titles = () => [...screen.getByRole("region", { name: "All books" }).querySelectorAll(".book-cover .sr-only, .lib-list-text > :first-child")].map((x) => x.textContent);

  it("shows every book in one list by name, NAS books included, with no collection or opened sections", () => {
    store.set("books", (b) => [...b, { id: "b3", title: "The Zebra", url: "https://example.org/3", shelf: "Ultrasound", kind: "book", addedAt: "2026-12-02", openCount: 4, lastOpened: "2026-12-03T00:00:00Z" }]);
    renderAt("/books");
    expect(titles()).toEqual(["Ferri", "Pro Git", "The Zebra"]);
    for (const name of ["Reference", "Ultrasound", "NAS Library", "Recently opened", "Most opened", "Recently added", "Favorites"]) expect(screen.queryByRole("region", { name })).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Sort books" }), { target: { value: "most" } });
    expect(titles()[0]).toBe("The Zebra");
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(titles()[0]).toBe("The Zebra");
  });

  it("collapses a section, remembers it, and still shows matches while searching", () => {
    const { unmount } = renderAt("/books");
    fireEvent.click(screen.getByRole("button", { name: "All books" }));
    expect(titles()).toEqual([]);
    unmount();
    renderAt("/books");
    expect(screen.getByRole("button", { name: "All books" }).getAttribute("aria-expanded")).toBe("false");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search books" }), { target: { value: "ferri" } });
    expect(titles()).toEqual(["Ferri"]);
  });

  it("resizes the covers and keeps the size", () => {
    renderAt("/books");
    fireEvent.change(screen.getByRole("slider", { name: "Cover size" }), { target: { value: "200" } });
    expect((document.querySelector(".lib") as HTMLElement).style.getPropertyValue("--tile")).toBe("200px");
    expect(JSON.parse(localStorage.getItem("cqos.books.size")!)).toEqual({ grid: 200, compact: 100 });
  });

  it("shows only the NAS books here instead of opening the folder", () => {
    renderAt("/books");
    expect(screen.queryByRole("link", { name: "Library books (NAS)" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Library books (NAS)" }));
    expect(titles()).toEqual(["Pro Git"]);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(titles()).toEqual(["Ferri", "Pro Git"]);
  });

  it("opens with only NAS books from the command", () => {
    renderAt("/books?source=nas");
    expect(titles()).toEqual(["Pro Git"]);
  });
});

describe("email", () => {
  it("shows labelled sample mail until an account is connected", () => {
    renderAt("/email");
    expect(screen.getByText(/Sample mail — these messages are fictional/)).toBeTruthy();
  });
});

describe("calendar and block schedule", () => {
  it("shows Google Calendar inline with the residency block schedule folded underneath", () => {
    store.set("settings", (st) => ({ ...st, googleCalendarEmbed: "https://calendar.google.com/calendar/embed?src=x", calendarView: undefined }));
    renderAt("/block-schedule");
    expect(screen.getByRole("heading", { level: 1, name: /Calendar/ })).toBeTruthy();
    expect(screen.getByTitle("Google Calendar").tagName).toBe("IFRAME");
    const fold = document.querySelector("details.cal-residency") as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    expect(screen.getByRole("link", { name: /Open in Google/ }).getAttribute("target")).toBe("_blank");
  });
});

describe("project grid quick entry", () => {
  it("adds tasks from a card's inline box, keeps focus, and shows the card's tasks", () => {
    renderAt("/projects?view=log");
    const p = store.get("projects").find((x) => x.status === "active")!;
    const card = screen.getByRole("article", { name: p.name });
    const title = within(card).getByRole("button", { name: p.name });
    expect(title.getAttribute("aria-expanded")).toBe("true");
    expect(within(card).getByRole("list")).toBeTruthy();

    const box = within(card).getByRole("textbox", { name: `Add task to ${p.name}` }) as HTMLInputElement;
    const shown = () => Number(/(\d+) tasks?/.exec(card.querySelector(".rlog-sub")!.textContent!)![1]);
    const shownBefore = shown();
    const before = store.get("tasks").filter((t) => t.projectId === p.id && t.status === "next").length;
    box.focus();
    fireEvent.change(box, { target: { value: "First quick task" } });
    fireEvent.submit(box.closest("form")!);
    fireEvent.change(box, { target: { value: "Second quick task" } });
    fireEvent.submit(box.closest("form")!);

    const next = store.get("tasks").filter((t) => t.projectId === p.id && t.status === "next");
    expect(next.length).toBe(before + 2);
    expect(next.map((t) => t.title)).toEqual(expect.arrayContaining(["First quick task", "Second quick task"]));
    expect(box.value).toBe("");
    expect(document.activeElement).toBe(box);
    expect(shown()).toBe(shownBefore + 2);
  });

  it("hides and shows a card's tasks when its title is clicked", () => {
    renderAt("/projects?view=log");
    const p = store.get("projects").find((x) => x.status === "active")!;
    const title = () => within(screen.getByRole("article", { name: p.name })).getByRole("button", { name: p.name });
    fireEvent.click(title());
    expect(store.get("projects").find((x) => x.id === p.id)!.card?.collapsed).toBe(true);
    expect(within(screen.getByRole("article", { name: p.name })).queryByRole("list")).toBeNull();
    fireEvent.click(title());
    expect(within(screen.getByRole("article", { name: p.name })).getByRole("list")).toBeTruthy();
  });

  it("shows when each done task was finished", () => {
    renderAt("/tasks?view=done");
    const t = store.get("tasks").find((x) => x.status === "done" && x.completedAt)!;
    const row = screen.getByRole("button", { name: t.title }).closest("li")!;
    expect(row.querySelector(`time[datetime="${t.completedAt}"]`)?.textContent).toMatch(/^Done /);
  });

  it("opens the import panel from the Import projects command", () => {
    renderAt("/projects?backup=import");
    const panel = screen.getByRole("button", { name: /Choose a file to import/ });
    expect(panel).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close backup" }));
    expect(screen.queryByRole("button", { name: /Choose a file to import/ })).toBeNull();
  });

  it("has no view switcher, stat tiles or filter row", () => {
    renderAt("/projects?view=cards");
    expect(screen.queryByRole("group", { name: "Project view" })).toBeNull();
    expect(screen.queryByText("Without next action")).toBeNull();
    expect(screen.queryByRole("searchbox", { name: "Search projects" })).toBeNull();
    expect(screen.getByRole("button", { name: /New project/ })).toBeTruthy();
  });

  it("shows the shared Mind dump beside the project grid", () => {
    store.set("tasks", (ts) => [{ id: "t-lab", title: "call the lab someday", status: "next", createdAt: "2026-12-01T00:00:00Z", source: "user" }, ...ts]);
    store.set("settings", (st) => ({ ...st, mindDumpCollapsed: undefined }));
    renderAt("/projects?view=log");
    const dump = screen.getByRole("complementary", { name: "Tasks list" });
    expect(dump.textContent).toContain("call the lab someday");
  });

  it("focuses the new-task box when a project page opens", () => {
    const p = store.get("projects")[0];
    renderAt(`/projects/${p.id}`);
    expect((document.activeElement as HTMLInputElement | null)?.getAttribute("aria-label")).toBe("Add a next action and press Enter");
  });
});

describe("on a phone", () => {
  const real = window.matchMedia;
  beforeEach(() => { window.matchMedia = ((q: string) => ({ matches: q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {} })) as never; });
  afterEach(() => { window.matchMedia = real; });

  it("the + button adds a dated task from any page", () => {
    renderAt("/launcher");
    fireEvent.click(within(screen.getByRole("navigation", { name: "Mobile navigation" })).getByRole("button", { name: "Add a task" }));
    const sheet = screen.getByRole("dialog", { name: "Add a task" });
    const box = within(sheet).getByRole("textbox", { name: "New task" });
    fireEvent.change(box, { target: { value: "Return Sam’s Friday book tomorrow 3pm" } });
    // "Friday" belongs to the title here, so take it back.
    const chip = within(sheet).queryByRole("button", { name: /keep “Friday” as text/ });
    if (chip) fireEvent.click(chip);
    fireEvent.submit(sheet);
    expect(store.get("tasks")[0]).toMatchObject({ title: expect.stringContaining("Return Sam’s"), status: "next", doAt: "15:00" });
    expect(screen.queryByRole("dialog", { name: "Add a task" })).toBeNull();
  });

  it("splits pasted lines into tasks", () => {
    renderAt("/tasks");
    fireEvent.click(within(screen.getByRole("navigation", { name: "Mobile navigation" })).getByRole("button", { name: "Add a task" }));
    fireEvent.change(screen.getByRole("textbox", { name: "New task" }), { target: { value: "milk\neggs\n\nbread" } });
    fireEvent.click(screen.getByRole("button", { name: "3 tasks" }));
    expect(store.get("tasks").slice(0, 3).map((t) => t.title)).toEqual(["milk", "eggs", "bread"]);
  });

  it("a tap opens the editor, where a day, time and repeat can be set", () => {
    store.set("tasks", (ts) => [{ id: "t-ph", title: "water plants", status: "next", createdAt: "2026-12-01T00:00:00Z", source: "user" }, ...ts]);
    renderAt("/tasks");
    fireEvent.click(screen.getByRole("button", { name: "water plants" }));
    const dialog = screen.getByRole("dialog", { name: "Edit task" });
    expect(within(dialog).queryByRole("link", { name: /Google Calendar/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Tomorrow" }));
    fireEvent.change(within(dialog).getByLabelText("Time"), { target: { value: "08:30" } });
    fireEvent.change(within(dialog).getByLabelText("Repeat"), { target: { value: "FREQ=DAILY" } });
    expect(within(dialog).getByRole("link", { name: /Google Calendar/ }).getAttribute("href")).toContain("text=water+plants");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save task" }));
    expect(store.get("tasks")[0]).toMatchObject({ doAt: "08:30", repeat: "FREQ=DAILY" });
  });

  it("the calendar lists days instead of Google's embed", () => {
    renderAt("/calendar");
    expect(screen.queryByTitle("Google Calendar")).toBeNull();
    expect(screen.getByRole("region", { name: "Today" })).toBeTruthy();
  });
});
