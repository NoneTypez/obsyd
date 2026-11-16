import { describe, expect, it } from "vitest";
import { FICTIONAL_EVM_PREFIX, fictionalEvmAddress, seededRandom } from "./fixtures";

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
