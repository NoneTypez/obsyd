import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { shortAddress } from "../format";
import { DEMO_RUN_OPTIONS, DEMO_RUN_PLAN, demoDryReport } from "./run-new-demo";

interface PrototypeRunNew {
  projects: { id: string; name: string; status: string; profiles: number; plugins: string[] }[];
  plugins: Record<string, string>;
  scopes: { id: string; name: string }[];
  targets: number;
  skipped: { label: string; reason: string }[];
  preview: {
    estCents: number;
    gasCents: number;
    rows: { name: string; addr: string; cents: number }[];
  };
  dry: { total: number; ok: number; failedLabel: string };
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

  it("checks the prototype's preview: its estimates, totals and the one target below the gas", () => {
    const done = demoDryReport(DEMO_RUN_PLAN, DEMO_RUN_PLAN.targets.length);
    expect([done.spend, done.gas]).toEqual([
      { raw: String(proto.preview.estCents), decimals: 2 },
      { raw: String(proto.preview.gasCents), decimals: 2 },
    ]);
    const rows = proto.preview.rows.map((_, i) => done.targets[i]?.spend);
    expect(rows).toEqual(proto.preview.rows.map((r) => ({ raw: String(r.cents), decimals: 2 })));
    expect(done.total).toBe(proto.dry.total);
    expect(done.targets.filter((t) => t.outcome === "passed")).toHaveLength(proto.dry.ok);
    const low = done.targets.filter((t) => t.outcome === "lowBalance");
    const names = new Map(DEMO_RUN_PLAN.targets.map((t) => [t.address, t.name]));
    expect(low.map((t) => names.get(t.address))).toEqual([proto.dry.failedLabel]);
    expect([done.going, done.finished]).toEqual([false, true]);
  });

  it("stands half way while the reference checks: 32 of 50, the first rows estimated", () => {
    const half = demoDryReport(DEMO_RUN_PLAN, 32);
    expect([half.done, half.total, half.going, half.finished]).toEqual([32, 50, true, false]);
    expect(half.targets[0]?.spend).toEqual({ raw: "1400", decimals: 2 });
    expect(half.targets[32]?.outcome).toBe("checking");
    expect(half.targets[33]?.outcome).toBe("waiting");
  });
});
