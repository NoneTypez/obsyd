import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { DEMO_NOTES } from "./project-progress-demo";
import { projectPagePreset } from "./stub-project-page";
import { createStubProjects } from "./stub-projects";

const card = (query: string) => parseDevParams(`?screen=project&${query}`);

async function pending(promise: Promise<unknown>) {
  return Promise.race([promise, Promise.resolve("pending")]);
}

describe("the stand-in progress, volume and notes of a project (J03)", () => {
  it("opens «Mark done» for a profile or a wallet on the reference task", () => {
    expect(projectPagePreset(card("tab=checklist&state=normal&overlay=mark-done"))).toEqual({
      overlay: "mark-done",
      task: "t4",
    });
    expect(projectPagePreset(card("tab=progress&state=normal&overlay=mark-done-wallet"))).toEqual({
      overlay: "mark-done-wallet",
      task: "t4",
    });
  });

  it("answers the tab of the state as the state says and every other read normally", async () => {
    const loading = createStubProjects(card("tab=progress&state=loading"));
    expect(await pending(loading.progress("nebula"))).toBe("pending");
    expect((await loading.page("nebula")).tasks).toHaveLength(8);
    await expect(createStubProjects(card("tab=volume&state=error")).volume("nebula")).rejects.toBe(
      "Storage",
    );
    const empty = createStubProjects(card("tab=progress&state=empty"));
    expect(await empty.progress("nebula")).toEqual({ tasks: [], rows: [], wallets: [] });
    const row = (await empty.list()).find((r) => r.id === "nebula");
    expect(row?.tasks).toBe(8);
    expect(
      (await createStubProjects(card("tab=volume&state=empty")).volume("nebula")).transactions,
    ).toBe(0);
    expect(
      (await createStubProjects(card("tab=progress&state=many")).progress("nebula")).rows,
    ).toHaveLength(200);
    expect(
      (await createStubProjects(card("tab=volume&state=many")).volume("nebula")).rows,
    ).toHaveLength(200);
    expect((await createStubProjects(card("tab=notes&state=normal")).page("nebula")).notes).toBe(
      DEMO_NOTES,
    );
    expect((await createStubProjects(card("tab=notes&state=empty")).page("nebula")).notes).toBe("");
    expect(await pending(createStubProjects(card("tab=notes&state=loading")).page("nebula"))).toBe(
      "pending",
    );
  });

  it("marks a task in memory: the matrix and the checklist count it, a second mark adds nothing", async () => {
    const projects = createStubProjects(card("tab=progress&state=normal"));
    const target = { profile: { id: "mp14" } };
    expect(await projects.markDone({ taskId: "t4", target })).toEqual({ added: true });
    expect(await projects.markDone({ taskId: "t4", target })).toEqual({ added: false });
    const farm = (await projects.progress("nebula")).rows.find((r) => r.profileId === "mp14");
    expect(farm?.done).toContain("t4");
    const task = (await projects.page("nebula")).tasks.find((t) => t.id === "t4");
    expect(task?.done).toBe(46);
    const wallet = { wallet: { id: "w-mp14" } };
    expect(await projects.markDone({ taskId: "t8", target: wallet })).toEqual({ added: true });
    await expect(
      projects.markDone({ taskId: "t8", target: { wallet: { id: "pool" } } }),
    ).rejects.toBe("NotFound");
  });

  it("keeps the saved notes", async () => {
    const projects = createStubProjects(card("tab=notes&state=normal"));
    await projects.saveNotes("nebula", "Re-check the form.");
    expect((await projects.page("nebula")).notes).toBe("Re-check the form.");
    await expect(projects.saveNotes("unknown", "x")).rejects.toBe("NotFound");
  });

  it("draws long profile names and a long note in the long state, which the reference does not draw (J04)", async () => {
    const projects = createStubProjects(card("tab=progress&state=long"));
    const names = (await projects.progress("nebula")).rows.map((row) => row.name);
    expect(names).toHaveLength(52);
    expect(names.filter((name) => name.length > 80).length).toBe(26);
    const volume = await createStubProjects(card("tab=volume&state=long")).volume("nebula");
    expect(volume.rows.filter((row) => row.name.length > 80)).toHaveLength(26);
    const notes = (await createStubProjects(card("tab=notes&state=long")).page("nebula")).notes;
    expect(notes.length).toBeGreaterThan(2000);
    expect(notes.split("\n").length).toBeGreaterThan(20);
  });
});
