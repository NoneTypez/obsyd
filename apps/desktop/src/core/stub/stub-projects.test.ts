import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubProjects, projectsPreset } from "./stub-projects";

const dev = (query: string) => parseDevParams(`?screen=projects&${query}`);

describe("the stand-in projects (J01)", () => {
  it("opens each reference state of the list", () => {
    expect(projectsPreset(dev("state=normal"))).toEqual({ status: "all" });
    expect(projectsPreset(dev("state=long&group=ended"))).toEqual({ status: "ended" });
    expect(projectsPreset(dev("state=normal&sort=asc&by=name"))).toEqual({
      status: "all",
      sort: { id: "name", desc: false },
    });
    expect(projectsPreset(dev("state=many&sort=desc&by=progress"))?.sort).toEqual({
      id: "progress",
      desc: true,
    });
    expect(projectsPreset(dev("state=normal&overlay=project-menu&target=orbit"))).toEqual({
      status: "all",
      overlay: "project-menu",
      target: "orbit",
    });
    expect(projectsPreset(dev("state=normal&overlay=project-delete"))?.target).toBe("nebula");
    expect(projectsPreset(parseDevParams("?screen=profiles&state=normal"))).toBeUndefined();
  });

  it("serves the list of the state, never answers while loading and refuses in the error state", async () => {
    expect(await createStubProjects(dev("state=many")).list()).toHaveLength(40);
    expect(await createStubProjects(dev("state=empty")).list()).toEqual([]);
    await expect(createStubProjects(dev("state=error")).list()).rejects.toBe("Storage");
    const loading = createStubProjects(dev("state=loading")).list();
    const answer = await Promise.race([loading, Promise.resolve("pending")]);
    expect(answer).toBe("pending");
  });

  it("creates, edits and deletes in memory, and refuses an empty name", async () => {
    const projects = createStubProjects(dev("state=normal"));
    const input = {
      name: " Vela Perps ",
      description: "",
      chains: ["evm" as const],
      status: "new" as const,
    };
    await expect(projects.create({ ...input, name: "  " })).rejects.toBe("NameEmpty");
    const id = await projects.create(input);
    const made = (await projects.list()).find((row) => row.id === id);
    expect(made?.name).toBe("Vela Perps");
    expect(made?.profiles).toEqual({ done: 0, total: 52 });
    await projects.update(id, { ...input, name: "Vela", status: "active" });
    expect((await projects.list()).find((row) => row.id === id)?.status).toBe("active");
    await projects.remove(id);
    expect(await projects.list()).toHaveLength(7);
    await expect(projects.remove(id)).rejects.toBe("NotFound");
  });
});
