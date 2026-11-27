import { describe, expect, it, vi } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubRuns, runsPreset } from "./stub-runs";

const dev = (query: string) => parseDevParams(`?screen=runs&${query}`);

describe("the stand-in runs (RN02)", () => {
  it("opens each reference state of the list", () => {
    expect(runsPreset(dev("state=normal"))).toEqual({ filter: "all" });
    expect(runsPreset(dev("state=long&group=stopped"))).toEqual({ filter: "stopped" });
    expect(runsPreset(dev("state=normal&sort=desc&by=acts"))?.sort).toEqual({
      id: "acts",
      desc: true,
    });
    expect(runsPreset(dev("state=long&sort=asc&by=spent"))?.sort).toEqual({
      id: "spent",
      desc: false,
    });
    expect(runsPreset(dev("state=normal&overlay=run-menu&target=h1"))?.menuOpen).toBe("h1");
    expect(runsPreset(dev("state=normal&overlay=run-menu"))?.menuOpen).toBe("h1");
    expect(runsPreset(parseDevParams("?screen=projects&state=normal"))).toBeUndefined();
  });

  it("serves the runs of the state, never answers while loading and refuses in the error state", async () => {
    expect(await createStubRuns(dev("state=normal")).list()).toHaveLength(11);
    expect(await createStubRuns(dev("state=idle")).list()).toHaveLength(9);
    expect(await createStubRuns(dev("state=many")).list()).toHaveLength(202);
    expect(await createStubRuns(dev("state=long")).list()).toHaveLength(7);
    expect(await createStubRuns(dev("state=empty")).list()).toEqual([]);
    await expect(createStubRuns(dev("state=error")).list()).rejects.toBe("Storage");
    const loading = vi.fn();
    void createStubRuns(dev("state=loading")).list().then(loading);
    await Promise.resolve();
    expect(loading).not.toHaveBeenCalled();
  });

  it("pauses and resumes a run in memory and tells every listener", async () => {
    const runs = createStubRuns(dev("state=normal"));
    const heard = vi.fn();
    runs.onChange(heard);
    await runs.pause("r1");
    expect((await runs.list()).find((row) => row.id === "r1")?.status).toBe("paused");
    expect(heard).toHaveBeenLastCalledWith("r1", "paused");
    await expect(runs.pause("r1")).rejects.toEqual({ kind: "Paused" });
    await runs.resume("r1");
    expect(heard).toHaveBeenLastCalledWith("r1", "running");
    await expect(runs.resume("h1")).rejects.toEqual({ kind: "Ended" });
  });

  it("tells the two endings of the toasts state to a listener", async () => {
    const heard = vi.fn();
    createStubRuns(dev("state=normal&overlay=run-toasts")).onChange(heard);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(heard.mock.calls).toEqual([
      ["r1", "done"],
      ["h6", "failed"],
    ]);
  });
});
