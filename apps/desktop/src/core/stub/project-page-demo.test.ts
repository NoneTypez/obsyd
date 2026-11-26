import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoPlugins, demoTasks } from "./project-page-demo";

interface PrototypeTask {
  id: string;
  label: string;
  plugin: string;
  done: number;
}
interface PrototypeData {
  pjDetail: { tasks: PrototypeTask[]; tasksLong: PrototypeTask[]; plugins: Record<string, string> };
}

// The prototype builds its checklist itself (data.js); the stub must give the very same tasks and plugins.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

describe("the checklist of the reference project (J02)", () => {
  const detail = prototypeData().pjDetail;

  it("gives the plugins of the prototype with their versions, in its order", () => {
    const expected = Object.entries(detail.plugins).map(([name, version]) => ({
      id: name,
      name,
      version,
    }));
    expect(demoPlugins()).toEqual(expected);
  });

  it.each([
    ["normal", "tasks"],
    ["long", "tasksLong"],
  ] as const)("gives the %s tasks of the prototype", (kind, key) => {
    const asRow = (task: PrototypeTask) => ({
      id: task.id,
      label: task.label,
      plugin: task.plugin
        ? { id: task.plugin, name: task.plugin, version: detail.plugins[task.plugin] }
        : null,
      done: task.done,
    });
    expect(demoTasks(kind)).toEqual(detail[key].map(asRow));
  });
});
