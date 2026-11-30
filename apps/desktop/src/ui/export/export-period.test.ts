import { beforeAll, describe, expect, it } from "vitest";
import type { SetInfo } from "../../core/bindings";
import { createStubExport } from "../../core/stub/stub-export";
import { exportRequest, initialForm, setPeriod } from "./export-state";

// The period of the journal's sets (L02, prototype exports.js `periodField`): the sets with a time offer it, the last
// seven days first; «All time» sends none.

let infos: SetInfo[];
beforeAll(async () => {
  infos = await createStubExport("normal").sets();
});

describe("the period of a set with a time", () => {
  it("is offered by the run log and the audit log only", () => {
    const timed = infos.filter((info) => info.period).map((info) => info.set);
    expect(timed).toEqual(["run_events", "audit"]);
  });

  it("starts at the last seven days and goes into the request of its set", () => {
    const form = initialForm(infos, { sets: ["run_events", "wallets"] });
    expect(form.periods).toEqual({ run_events: "week", audit: "week" });
    const sets = exportRequest(form, undefined).sets;
    const [log, wallets] = ["run_events", "wallets"].map((set) => sets.find((s) => s.set === set));
    expect(log?.period).toBe("week");
    expect(wallets).not.toHaveProperty("period");
  });

  it("sends no period for all time", () => {
    const form = setPeriod(initialForm(infos, { sets: ["audit"] }), "audit", null);
    expect(exportRequest(form, undefined).sets[0]).not.toHaveProperty("period");
    const day = setPeriod(form, "audit", "day");
    expect(exportRequest(day, undefined).sets[0]?.period).toBe("day");
  });
});
