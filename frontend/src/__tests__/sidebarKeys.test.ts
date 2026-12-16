import { describe, expect, it } from "vitest";
import { ROUTES } from "../core/commands";
import { DEFAULT_HIDDEN, sidebarOrder } from "../core/navLayout";

describe("sidebar Alt+number order", () => {
  it("follows the on-screen order: pinned first, then More, hidden pages left out", () => {
    const order = sidebarOrder(ROUTES, { sidebarPinned: ["/projects", "/launcher"], sidebarHidden: ["/research", "/review"] });
    expect(order.slice(0, 2)).toEqual(["/projects", "/launcher"]);
    expect(order).not.toContain("/research");
    expect(order).not.toContain("/review");
    expect(new Set(order).size).toBe(order.length);
  });
  it("hides Research and Weekly Review by default", () => {
    expect(DEFAULT_HIDDEN).toEqual(expect.arrayContaining(["/research", "/review"]));
    expect(sidebarOrder(ROUTES, {})).not.toContain("/research");
  });
});
