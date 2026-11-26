import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { DEMO_DESCRIPTION, demoProjects } from "./projects-demo";

interface PrototypeProject {
  id: string;
  name: string;
  nets: string[];
  status: string;
  done: number;
  total: number;
  tasks: number;
  upd: string;
}
interface PrototypeData {
  projectsList: Record<string, PrototypeProject[]>;
  pjDetail: { id: string; desc: string; tasks: { plugin: string }[] };
}

// The prototype builds its demo projects itself (data.js); the stub must give the very same rows.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

describe("the demo projects of the reference (J01)", () => {
  const data = prototypeData();

  it.each(["normal", "long", "many"] as const)("gives the %s list of the prototype", (kind) => {
    const plugins = new Set(data.pjDetail.tasks.map((x) => x.plugin).filter(Boolean)).size;
    const asRow = (p: PrototypeProject) => ({
      id: p.id,
      name: p.name,
      description: p.id === data.pjDetail.id ? data.pjDetail.desc : "",
      chains: p.nets,
      status: p.status,
      tasks: p.tasks,
      // Only the reference project has a checklist (J02): its plugins, each once.
      plugins: p.id === data.pjDetail.id ? plugins : 0,
      profiles: { done: p.done, total: p.total },
      updatedAt: p.upd.replace(/Z$/, ""),
    });
    expect(demoProjects(kind)).toEqual((data.projectsList[kind] ?? []).map(asRow));
  });

  it("keeps the description of the reference project", () => {
    expect(DEMO_DESCRIPTION).toBe(data.pjDetail.desc);
  });
});
