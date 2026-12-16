import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShareDaysOff, type ShareState } from "../apps/comms/ShareDaysOff";

vi.mock("../core/os", () => ({ useOS: () => ({ toast: vi.fn() }) }));
afterEach(() => vi.unstubAllGlobals());

const base: ShareState = { on: false, name: "CQ", hours: true, days: [{ day: "2026-12-15", kind: "unknown", text: "" }] };
const serve = (answers: [number, unknown][]) => {
  const f = vi.fn<(url: string, init?: { method?: string; body?: string }) => Promise<unknown>>(async () => { const [status, body] = answers.shift()!; return { ok: status < 400, status, json: async () => body }; });
  vi.stubGlobal("fetch", f);
  return f;
};

describe("ShareDaysOff", () => {
  it("publishes only when asked, then shows the link", async () => {
    const f = serve([[200, base], [200, { ...base, on: true, url: "https://me.github.io/days-off/" }]]);
    render(<ShareDaysOff onClose={() => {}} />);
    const button = await screen.findByRole("button", { name: "Create public link" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][1]).toBeUndefined();
    fireEvent.click(button);
    expect((await screen.findByRole("link", { name: "me.github.io/days-off/" })).getAttribute("href")).toBe("https://me.github.io/days-off/");
    expect(f.mock.calls[1][1]?.body).toBe('{"on":true}');
    expect(screen.getByRole("button", { name: "Take the page down" })).toBeTruthy();
  });

  it("says why it couldn’t publish", async () => {
    serve([[200, base], [403, { detail: "Change sharing on the computer that runs CQ OS." }]]);
    render(<ShareDaysOff onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Create public link" }));
    expect((await screen.findByRole("alert")).textContent).toContain("on the computer that runs CQ OS");
  });
});
