import { describe, expect, it } from "vitest";
import {
  demoWalletRows,
  FICTIONAL_EVM_PREFIX,
  fictionalEvmAddress,
  seededRandom,
} from "./fixtures";

describe("seededRandom", () => {
  it("repeats the same sequence for the same seed", () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it("stays within [0, 1)", () => {
    const next = seededRandom(1);
    for (let i = 0; i < 200; i++) {
      const value = next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe("fictionalEvmAddress", () => {
  it("has the shape of an EVM address and the fictional prefix", () => {
    const address = fictionalEvmAddress(3);
    expect(address).toMatch(/^0x[0-9a-f]{40}$/);
    expect(address.startsWith(FICTIONAL_EVM_PREFIX)).toBe(true);
  });

  it("is deterministic and differs between seeds", () => {
    expect(fictionalEvmAddress(5)).toBe(fictionalEvmAddress(5));
    expect(fictionalEvmAddress(5)).not.toBe(fictionalEvmAddress(6));
  });

  it("never looks like a 64-digit private key", () => {
    for (let seed = 0; seed < 50; seed++) {
      expect(fictionalEvmAddress(seed)).not.toMatch(/[0-9a-f]{64}/);
    }
  });
});

describe("demoWalletRows", () => {
  it("makes the asked number of rows with unique ids and fictional addresses", () => {
    const rows = demoWalletRows(48);
    expect(rows).toHaveLength(48);
    expect(new Set(rows.map((row) => row.id)).size).toBe(48);
    expect(rows.every((row) => row.address.startsWith(FICTIONAL_EVM_PREFIX))).toBe(true);
  });

  it("is deterministic, and the first rows do not change when more are asked for", () => {
    expect(demoWalletRows(10)).toEqual(demoWalletRows(10));
    expect(demoWalletRows(5000).slice(0, 10)).toEqual(demoWalletRows(10));
  });

  it("keeps money as integer cents (bigint) and has rows without a profile", () => {
    const rows = demoWalletRows(200);
    expect(rows.every((row) => typeof row.valueCents === "bigint" && row.valueCents >= 0n)).toBe(
      true,
    );
    expect(rows.some((row) => row.profile === null)).toBe(true);
    expect(rows.some((row) => row.profile !== null)).toBe(true);
  });
});
