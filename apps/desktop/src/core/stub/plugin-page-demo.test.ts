import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoPluginPage } from "./plugin-page-demo";
import { demoPlugins } from "./plugins-demo";

interface PrototypeRun {
  id: string;
  project: string;
  plugin: string;
  status: string;
  done: number;
  total: number;
  startIso: string;
}
interface PrototypePlugin {
  id: string;
  entry: string;
  used: { id: string; name: string; status: string; tasks: string[] }[];
}
interface PrototypeData {
  plugins: { normal: PrototypePlugin[] };
  runList: { active: PrototypeRun[]; normal: PrototypeRun[] };
}

// The prototype builds its demo data itself (data.js): the stub gives the same cards.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const STATUS: Record<string, string> = { doneErr: "doneErrors" };

describe("the demo page of a plugin (PL05)", () => {
  const data = prototypeData();
  const runs = [...data.runList.active, ...data.runList.normal];

  it.each(demoPlugins("normal").map((row) => row.id))("gives the card of %s", (id) => {
    const plugin = data.plugins.normal.find((p) => p.id === id);
    if (!plugin) throw new Error(`no ${id} in the prototype`);
    // The card shows the five newest runs of the plugin (prototype `runsTable`).
    const recent = runs
      .filter((run) => run.plugin === id)
      .sort((a, b) => b.startIso.localeCompare(a.startIso))
      .slice(0, 5);
    expect(demoPluginPage(id)).toEqual({
      entry: plugin.entry,
      used: plugin.used.map((use) => ({
        projectId: use.id,
        name: use.name,
        status: use.status,
        tasks: use.tasks,
      })),
      runs: recent.map((run) => ({
        runId: run.id,
        project: run.project,
        startedAt: run.startIso.replace(/Z$/, ""),
        status: STATUS[run.status] ?? run.status,
        actions: { done: run.done, total: run.total },
      })),
    });
  });
});
