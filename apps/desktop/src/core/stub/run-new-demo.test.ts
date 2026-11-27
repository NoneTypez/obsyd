import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { shortAddress } from "../format";
import { DEMO_RUN_OPTIONS, DEMO_RUN_PLAN } from "./run-new-demo";

interface PrototypeRunNew {
  projects: { id: string; name: string; status: string; profiles: number; plugins: string[] }[];
  plugins: Record<string, string>;
  scopes: { id: string; name: string }[];
  targets: number;
  skipped: { label: string; reason: string }[];
  preview: { rows: { name: string; addr: string }[] };
}

// The prototype builds its demo data itself (data.js): the stub gives the same wizard.
function prototype(): PrototypeRunNew {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: { runNew: PrototypeRunNew } } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data.runNew;
  if (!data) throw new Error("the prototype has no new-run wizard");
  return data;
}

describe("the new-run wizard of the reference", () => {
  const proto = prototype();

  it("offers the projects of the prototype with the versions it names", () => {
    expect(DEMO_RUN_OPTIONS.projects).toEqual(proto.projects);
    for (const project of proto.projects) {
      for (const id of project.plugins) {
        const plugin = DEMO_RUN_OPTIONS.plugins.find((p) => p.id === id);
        expect(plugin?.version).toBe(proto.plugins[id]);
        expect(plugin?.enabled).toBe(true);
      }
    }
    expect(DEMO_RUN_OPTIONS.groups.map((g) => g.id)).toEqual(
      proto.scopes.slice(1).map((s) => s.id),
    );
    expect(DEMO_RUN_OPTIONS.groups.map((g) => g.name)).toEqual(
      proto.scopes.slice(1).map((s) => s.name),
    );
  });

  it("plans the prototype's targets, skipped ones and preview wallets", () => {
    expect(DEMO_RUN_PLAN.targets).toHaveLength(proto.targets);
    expect(DEMO_RUN_PLAN.skipped.map((s) => [s.name, s.reason])).toEqual(
      proto.skipped.map((s) => [s.label, s.reason]),
    );
    const shown = DEMO_RUN_PLAN.targets.slice(0, proto.preview.rows.length);
    expect(shown.map((t) => [t.name, shortAddress(t.address)])).toEqual(
      proto.preview.rows.map((r) => [r.name, r.addr]),
    );
    expect(DEMO_RUN_OPTIONS.plugins.filter((p) => !p.enabled).map((p) => p.id)).toEqual(["probe"]);
  });
});
