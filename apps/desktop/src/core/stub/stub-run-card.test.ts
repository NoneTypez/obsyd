import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubRuns } from "./stub-runs";
import { runCardPreset } from "./stub-run-card";

const dev = (query: string) => parseDevParams(`?screen=run&${query}`);

describe("the stand-in run card (RN04)", () => {
  it("opens the dialog of the reference overlay", () => {
    expect(runCardPreset(dev("state=running&overlay=run-stop"))).toEqual({ dialog: "stop" });
    expect(runCardPreset(dev("state=running&overlay=run-retry"))).toEqual({ dialog: "retry" });
    expect(runCardPreset(dev("state=done"))).toEqual({});
    expect(runCardPreset(parseDevParams("?screen=runs"))).toBeUndefined();
  });

  it("lists the reference run in every state, and only the card's own read loads or fails", async () => {
    const loading = createStubRuns(dev("state=loading"));
    const rows = await loading.list();
    expect(rows[0]).toMatchObject({ id: "r1", project: "Nebula L2", plugin: "claim" });
    const settled = await Promise.race([
      loading.detail("r1").then(() => "answered"),
      new Promise((resolve) => setTimeout(() => resolve("waiting"), 20)),
    ]);
    expect(settled).toBe("waiting");
    await expect(createStubRuns(dev("state=error")).detail("r1")).rejects.toEqual({
      kind: "Storage",
    });
  });

  it("the long state names the run by the long project", async () => {
    const rows = await createStubRuns(dev("state=long")).list();
    expect(rows[0]?.project).toBe("Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign");
  });

  it("a stop ends the run and tells the list and the log", async () => {
    const runs = createStubRuns(dev("state=running"));
    const heard: string[] = [];
    runs.onChange((runId, status) => heard.push(`${runId}:${status}`));
    runs.onLog((runId) => heard.push(`log:${runId}`));
    await runs.stop("r1");
    expect((await runs.detail("r1")).status).toBe("stopped");
    expect((await runs.list())[0]?.status).toBe("stopped");
    expect(heard).toEqual(["r1:stopped", "log:r1"]);
  });

  it("«Retry failed» puts the failed targets back in the queue", async () => {
    const runs = createStubRuns(dev("state=running"));
    expect(await runs.retryFailed("r1")).toBe(3);
    const targets = (await runs.detail("r1")).targets;
    expect(targets.some((t) => t.status === "failed")).toBe(false);
  });
});
