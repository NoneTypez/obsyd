import { describe, expect, it } from "vitest";
import { CATALOGS } from "../../../core/i18n/catalog";
import { createTranslator } from "../../../core/i18n/translator";
import type { LogLine } from "../../../core/log-service";
import { eventView } from "./event-view";

const { t } = createTranslator("en", CATALOGS, { strict: true });

const failed: LogLine = {
  seq: 7,
  at: "2026-11-13T19:37:00.000",
  level: "error",
  source: "run",
  run: { id: "r1", project: "Nebula L2", plugin: "claim" },
  step: "claim",
  event: "failedItem",
  vars: [{ name: "err", value: "nonce" }],
  target: "Farm 007",
  attempt: 4,
  unread: false,
};

describe("the details of a journal line (LG-03)", () => {
  it("names the run, the step, the target and its attempt, and says the whole message", () => {
    expect(eventView(failed, t, "en")).toEqual({
      run: "Nebula L2 · claim",
      runId: "r1",
      step: "claim",
      item: "Farm 007",
      attempt: "4",
      message: "Farm 007: failed. Nonce too low",
      note: null,
    });
  });

  it("says when a line is about the whole run", () => {
    const start = { ...failed, event: "userStop", vars: [], target: null, attempt: null };
    const view = eventView(start, t, "en");
    expect([view.item, view.attempt, view.note]).toEqual([
      "—",
      "—",
      "The event concerns the whole run, not one item.",
    ]);
  });

  it("says when a line comes from a data source and has no run to open", () => {
    const source: LogLine = {
      ...failed,
      source: "data",
      run: null,
      step: "",
      event: "rpc",
      vars: [],
      target: null,
      attempt: null,
    };
    const view = eventView(source, t, "en");
    expect(view).toMatchObject({ run: "System", runId: null, step: null, item: "—" });
    expect(view.note).toBe("This event belongs to no run: it comes from a data source.");
  });
});
