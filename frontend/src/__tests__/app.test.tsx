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
    renderAt("/");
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
    renderAt("/");
    const before = store.get("tasks").filter((t) => t.status === "done").length;
    fireEvent.click(screen.getByRole("button", { name: /Complete “Sign and return chart-audit attestation”/ }));
    expect(store.get("tasks").filter((t) => t.status === "done").length).toBe(before + 1);
  });

  it("adds an application through the launcher UI", () => {
    renderAt("/launcher");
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
