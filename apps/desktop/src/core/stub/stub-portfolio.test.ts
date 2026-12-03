import { describe, expect, it } from "vitest";
import { createStubCore } from "./stub-core";

describe("the dashboard reads of the stub core (D03)", () => {
  it("serves the reference series and quotes on the dashboard", async () => {
    const core = createStubCore("?screen=dashboard&state=normal");
    const chart = await core.portfolio.chart(null, "24h");
    expect(chart.points).toHaveLength(24);
    expect(chart.latest).toEqual({
      ts: "2026-11-13T21:42:00",
      usd: { raw: "18432640", decimals: 2 },
    });
    expect((await core.portfolio.chart("evm", "90d")).points).toHaveLength(45);
    expect(await core.portfolio.quotes()).toHaveLength(7);
  });

  it("follows the reference states: no history, offline and many quotes", async () => {
    const empty = createStubCore("?screen=dashboard&state=nohistory").portfolio;
    expect((await empty.chart(null, "7d")).points).toEqual([]);
    expect((await empty.chart(null, "7d")).latest?.usd.raw).toBe("18432640");
    // The reference has no series without history, yet it has the quotes (prototype: only `D.series` is null).
    expect(await empty.quotes()).toHaveLength(7);
    const offline = createStubCore("?screen=dashboard&state=offline").portfolio;
    expect((await offline.chart(null, "7d")).latest?.ts).toBe("2026-11-13T20:58:00");
    const many = createStubCore("?screen=dashboard&state=many").portfolio;
    expect(await many.quotes()).toHaveLength(20);
  });

  it("never answers while the dashboard loads and refuses in its error state", async () => {
    const loading = createStubCore("?screen=dashboard&state=loading").portfolio;
    const settled = await Promise.race([
      loading.chart(null, "30d").then(() => "answered"),
      new Promise((resolve) => setTimeout(() => resolve("waiting"), 20)),
    ]);
    expect(settled).toBe("waiting");
    const error = createStubCore("?screen=dashboard&state=error").portfolio;
    await expect(error.chart(null, "30d")).rejects.toBe("Storage");
  });

  it("serves the normal data on every other screen", async () => {
    const core = createStubCore("?screen=wallets&state=nohistory");
    expect((await core.portfolio.chart(null, "30d")).points).toHaveLength(30);
  });
});
