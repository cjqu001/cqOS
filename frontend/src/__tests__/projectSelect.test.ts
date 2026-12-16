import { describe, expect, it } from "vitest";
import { deleteProjects, isBareClick, projectTasks } from "../apps/projects/util";
import * as seed from "../data/seed";

describe("project multi-select", () => {
  const projects = seed.seedProjects();
  const tasks = seed.seedTasks();

  it("deletes several projects and sends only their tasks to Trash", () => {
    const withTasks = projects.filter((p) => projectTasks(p.id, tasks).length).slice(0, 2);
    const ids = withTasks.map((p) => p.id);
    const r = deleteProjects(projects, tasks, ids);
    expect(r.projects.map((p) => p.id)).toEqual(projects.filter((p) => !ids.includes(p.id)).map((p) => p.id));
    expect(r.tasks.length).toBe(tasks.length);
    expect(r.tasks.filter((t) => t.projectId && ids.includes(t.projectId)).every((t) => t.status === "trash")).toBe(true);
    const others = (ts: typeof tasks) => ts.filter((t) => !t.projectId || !ids.includes(t.projectId));
    expect(others(r.tasks)).toEqual(others(tasks));
  });

  it("does nothing with an empty selection", () => {
    const r = deleteProjects(projects, tasks, []);
    expect(r.projects).toEqual(projects);
    expect(r.tasks).toEqual(tasks);
  });

  it("only treats clicks on the bare card as selection clicks", () => {
    const card = document.createElement("article");
    const btn = document.createElement("button");
    const span = document.createElement("span");
    btn.appendChild(span);
    card.append(btn, document.createElement("p"));
    expect(isBareClick(card)).toBe(true);
    expect(isBareClick(card.querySelector("p"))).toBe(true);
    expect(isBareClick(span)).toBe(false);
    expect(isBareClick(null)).toBe(true);
  });
});
