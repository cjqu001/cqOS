import { describe, expect, it } from "vitest";
import { dashboardSections, hostLabel } from "../apps/launcher/dashboard";
import { buildCommands, interpret } from "../core/commands";
import type { AppEntry, Category } from "../core/types";

const app = (id: string, p: Partial<AppEntry>): AppEntry => ({
  id, name: id, description: "", url: "", icon: "Globe", category: "a", favorite: false, pinned: false, order: 0, aliases: [],
  integration: 1, lifecycle: "existing", openIn: "new", embed: false, healthCheck: false, ...p,
});
const cats: Category[] = [{ id: "b", name: "B", order: 1 }, { id: "a", name: "A", order: 0 }];

describe("home dashboard", () => {
  it("groups linked apps by category order and drops ones without a link", () => {
    const s = dashboardSections([
      app("x", { url: "http://nas:1", category: "b", order: 2 }),
      app("y", { url: "", route: "/tasks", category: "a" }),
      app("z", { url: "https://z.example", category: "a", order: 1 }),
      app("w", { url: "obsidian://open", category: "gone", order: 3 }),
    ], cats);
    expect(s.map((x) => [x.name, x.apps.map((a) => a.id)])).toEqual([["A", ["z"]], ["B", ["x"]], ["Other", ["w"]]]);
  });

  it("filters by name, alias and host", () => {
    const apps = [app("jelly", { name: "Jellyfin", url: "http://home-nas:8096" }), app("gh", { name: "GitHub", url: "https://github.com/x", aliases: ["code"] })];
    expect(dashboardSections(apps, cats, "8096")[0].apps.map((a) => a.id)).toEqual(["jelly"]);
    expect(dashboardSections(apps, cats, "code")[0].apps.map((a) => a.id)).toEqual(["gh"]);
    expect(dashboardSections(apps, cats, "nothing")).toEqual([]);
  });

  it("labels hosts", () => {
    expect(hostLabel("http://home-nas:5055/study")).toBe("home-nas:5055");
    expect(hostLabel("https://www.aafp.org/x")).toBe("aafp.org");
    expect(hostLabel("obsidian://open")).toBe("obsidian");
  });

  it("is reachable by voice without taking over 'home'", () => {
    const cmds = buildCommands([]);
    expect(interpret("open home dashboard", cmds)?.command.id).toBe("nav:/launcher");
    expect(interpret("go home", cmds)?.command.id).toBe("nav:/launcher");
  });
});
