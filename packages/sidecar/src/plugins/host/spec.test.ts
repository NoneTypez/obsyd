// The browser of a target in the params of `plugin.run` (PL03): the core names the profile's browser folder, an
// absolute path of its own, or null for a wallet of the pool.
import { describe, expect, it } from "vitest";
import { readSpec } from "./spec.ts";

function params(browser: unknown) {
  return {
    runId: "00000000-0000-4000-8000-000000000001",
    itemId: "00000000-0000-4000-8000-000000000002",
    root: "/data/plugins",
    key: "spec",
    hash: "0".repeat(64),
    mode: "live",
    deadlineMs: Date.now() + 60_000,
    target: { kind: "wallet", profile: null, wallets: [] },
    accounts: [],
    wallet: null,
    proxy: null,
    rpc: {},
    browser,
  };
}

describe("readSpec", () => {
  it("reads the profile's browser folder, or none", () => {
    expect(readSpec(params({ dir: "/data/browser/p1" })).browser).toEqual({
      dir: "/data/browser/p1",
    });
    expect(readSpec(params(null)).browser).toBeNull();
  });

  it.each([
    ["no browser field", undefined],
    ["a relative folder", { dir: "browser/p1" }],
    ["a folder that is not text", { dir: 7 }],
    ["a field of its own", { dir: "/data/browser/p1", proxy: "x" }],
  ])("refuses %s", (_, browser) => {
    expect(() => readSpec(params(browser))).toThrow();
  });
});
