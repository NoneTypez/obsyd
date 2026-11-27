import { describe, expect, it } from "vitest";
import { CATALOGS } from "../../core/i18n/catalog";
import { createTranslator } from "../../core/i18n/translator";
import type { RunRow } from "../../core/runs-service";
import { demoActive, demoHistory } from "../../core/stub/runs-demo";
import { runToast } from "./run-toast";

const en = createTranslator("en", CATALOGS, { strict: true });
const ru = createTranslator("ru", CATALOGS, { strict: true });
const row = (id: string): RunRow => {
  const found = [...demoActive(0), ...demoHistory("normal")].find((r) => r.id === id);
  if (!found) throw new Error(id);
  return found;
};

describe("the toast of a run's end (RN02)", () => {
  it("says the reference's words for a done and a failed run", () => {
    expect(runToast("done", row("r1"), en)).toEqual({
      kind: "success",
      title: "Run finished",
      text: "Nebula L2 · claim: all 50 targets are done.",
    });
    expect(runToast("done", row("r1"), ru)?.text).toBe(
      "Nebula L2 · claim: все 50 целей выполнены.",
    );
    expect(runToast("failed", row("h6"), en)).toEqual({
      kind: "error",
      title: "Run failed",
      text: "Aster Vault · form: plugin exited unexpectedly.",
    });
    expect(runToast("failed", row("h6"), ru)?.text).toBe(
      "Aster Vault · form: плагин неожиданно завершился.",
    );
  });

  it("words the number of targets in each form", () => {
    const one = { ...row("r1"), targets: { total: 1, failed: 0, stopped: 0 } };
    expect(runToast("done", one, en)?.text).toBe("Nebula L2 · claim: 1 target is done.");
    const three = { ...row("r1"), targets: { total: 3, failed: 0, stopped: 0 } };
    expect(runToast("done", three, ru)?.text).toBe("Nebula L2 · claim: все 3 цели выполнены.");
  });

  it("warns of a run done with errors and of one stopped at its limit", () => {
    const errors = { ...row("h3"), targets: { total: 26, failed: 2, stopped: 0 } };
    expect(runToast("doneErrors", errors, en)).toEqual({
      kind: "warning",
      title: "Done with errors",
      text: "The run finished, 2 targets failed. Retry them with a new permission or read the log.",
    });
    const limit = { ...row("h1"), targets: { total: 20, failed: 0, stopped: 4 } };
    expect(runToast("limit", limit, en)).toEqual({
      kind: "warning",
      title: "Stopped at limit",
      text: "The spend limit was reached: $1,500 of $1,500. 4 targets were not started.",
    });
  });

  it("is silent for a start, a pause, a stop by the person and an interrupted run", () => {
    for (const status of ["running", "paused", "stopped", "interrupted"] as const) {
      expect(runToast(status, row("r1"), en)).toBeNull();
    }
  });
});
