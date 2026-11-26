import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { projectPagePreset } from "./stub-project-page";
import { createStubProjects } from "./stub-projects";

const card = (query: string) => parseDevParams(`?screen=project&tab=checklist&${query}`);

async function pending(promise: Promise<unknown>) {
  return Promise.race([promise, Promise.resolve("pending")]);
}

describe("the stand-in project card (J02)", () => {
  it("opens the dialogs and the task menu of the reference", () => {
    expect(projectPagePreset(card("state=normal"))).toBeUndefined();
    expect(projectPagePreset(card("state=normal&overlay=task-menu&target=t3"))).toEqual({
      overlay: "task-menu",
      task: "t3",
    });
    expect(projectPagePreset(card("state=normal&overlay=task-edit"))?.task).toBe("t3");
    expect(projectPagePreset(card("state=normal&overlay=project-export"))).toBeUndefined();
    expect(projectPagePreset(parseDevParams("?screen=projects&overlay=task-add"))).toBeUndefined();
  });

  it("answers the summary in every state and the checklist as the state says", async () => {
    const normal = createStubProjects(card("state=normal"));
    expect((await normal.page("nebula")).tasks).toHaveLength(8);
    const loading = createStubProjects(card("state=loading"));
    expect(await loading.list()).toHaveLength(7);
    expect(await pending(loading.page("nebula"))).toBe("pending");
    const error = createStubProjects(card("state=error"));
    expect(await error.list()).toHaveLength(7);
    await expect(error.page("nebula")).rejects.toBe("Storage");
    const empty = createStubProjects(card("state=empty"));
    const row = (await empty.list()).find((r) => r.id === "nebula");
    expect([row?.tasks, row?.plugins, row?.profiles.done]).toEqual([0, 0, 45]);
    expect((await empty.page("nebula")).tasks).toEqual([]);
    const long = createStubProjects(card("state=long"));
    expect((await long.list())[0]?.name).toMatch(/^Nebula Layer-2/);
    expect((await long.page("nebula")).tasks[0]?.label).toMatch(/confirmation email$/);
  });

  it("adds, edits, moves and deletes tasks in memory and counts them in the list", async () => {
    const projects = createStubProjects(card("state=normal"));
    const id = await projects.addTask({ projectId: "nebula", label: " Vote ", pluginId: "vote" });
    let tasks = (await projects.page("nebula")).tasks;
    expect(tasks.at(-1)).toMatchObject({ id, label: "Vote", plugin: { name: "vote" }, done: 0 });
    const nebula = async () => (await projects.list()).find((r) => r.id === "nebula");
    expect([(await nebula())?.tasks, (await nebula())?.plugins]).toEqual([9, 8]);
    await projects.updateTask({ taskId: "t3", label: "Pool", pluginId: null });
    await projects.moveTask("t3", "up");
    tasks = (await projects.page("nebula")).tasks;
    expect(tasks.slice(0, 3).map((t) => t.label)).toEqual([
      "Bridge ETH to Nebula",
      "Pool",
      "Swap on Nebula DEX",
    ]);
    await projects.removeTask("t3");
    expect((await projects.page("nebula")).tasks).toHaveLength(8);
  });

  it("refuses what the core refuses", async () => {
    const projects = createStubProjects(card("state=normal"));
    await expect(
      projects.addTask({ projectId: "nebula", label: " ", pluginId: null }),
    ).rejects.toBe("LabelEmpty");
    await expect(projects.addTask({ projectId: "nope", label: "A", pluginId: null })).rejects.toBe(
      "NotFound",
    );
    await expect(projects.moveTask("t1", "up")).rejects.toBe("Edge");
    await expect(projects.moveTask("t8", "down")).rejects.toBe("Edge");
    await expect(projects.removeTask("t99")).rejects.toBe("NotFound");
    await expect(projects.page("nope")).rejects.toBe("NotFound");
  });
});
