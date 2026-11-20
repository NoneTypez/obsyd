import { describe, expect, it } from "vitest";
import { chainOf } from "./chains";

describe("the networks of the reference", () => {
  it("names each network and its logo as the reference does", () => {
    expect(chainOf("evm")).toEqual({ label: "EVM", logo: "ethereum" });
    expect(chainOf("solana")).toEqual({ label: "SOL", logo: "solana" });
    expect(chainOf("cosmos")).toEqual({ label: "ATOM", logo: "cosmos" });
    expect(chainOf("bitcoin").label).toBe("BTC");
    expect(chainOf("ton").label).toBe("TON");
    expect(chainOf("sui").label).toBe("SUI");
  });

  it("names a network it does not know by its key, without a logo", () => {
    expect(chainOf("aptos")).toEqual({ label: "APTOS", logo: undefined });
  });
});
