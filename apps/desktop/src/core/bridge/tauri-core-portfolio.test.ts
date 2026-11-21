import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

const CHART = {
  points: [{ ts: "2026-11-21T11:00:00Z", usd: { raw: "68256", decimals: 1 } }],
  latest: { ts: "2026-11-21T11:00:00Z", usd: { raw: "68256", decimals: 1 } },
};

describe("the dashboard reads of the real core (D03)", () => {
  it("asks portfolio_chart for one series over one period", async () => {
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      return CHART;
    });
    expect(await createTauriCore().portfolio.chart("evm", "7d")).toEqual(CHART);
    expect(await createTauriCore().portfolio.chart(null, "24h")).toEqual(CHART);
    expect(calls).toEqual([
      { command: "portfolio_chart", args: { request: { network: "evm", period: "7d" } } },
      { command: "portfolio_chart", args: { request: { network: null, period: "24h" } } },
    ]);
  });

  it("asks portfolio_quotes with nothing and refuses with the error of the core", async () => {
    const quote = {
      asset: "ETH",
      price: { raw: "341280", decimals: 2 },
      change24hBp: 120,
      fetchedAt: "2026-11-21T11:00:00Z",
    };
    mockIPC((command) => (command === "portfolio_quotes" ? [quote] : null));
    expect(await createTauriCore().portfolio.quotes()).toEqual([quote]);
    clearMocks();
    mockIPC(() => {
      throw "Locked";
    });
    await expect(createTauriCore().portfolio.quotes()).rejects.toBe("Locked");
  });
});
