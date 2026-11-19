import { describe, expect, it } from "vitest";
import type { WalletRow } from "../../core/wallets-service";
import { chainOf, filterWallets, shortAddress, usdSortKey } from "./wallets-view";

const wallet = (over: Partial<WalletRow>): WalletRow => ({
  id: "w",
  chain: "evm",
  address: "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
  label: "",
  profile: null,
  usd: null,
  updatedAt: null,
  ...over,
});

describe("the wallet list in the window (W01)", () => {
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

  it("cuts a long address to its first six and last four characters", () => {
    expect(shortAddress("0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826")).toBe("0xCD2a…D826");
  });

  it("shows an address short enough as it is", () => {
    expect(shortAddress("bc1q4b…uav")).toBe("bc1q4b…uav");
    expect(shortAddress("0x7a3e…f21c")).toBe("0x7a3e…f21c");
  });

  const rows = [
    wallet({ id: "a", label: "Farm 014 · EVM", profile: "Farm 014" }),
    wallet({ id: "b", label: "Pool 0412", address: "0xe7d5000000000000000000000000000000064ad" }),
    wallet({ id: "c", label: "Cold storage", profile: "Cold storage", chain: "bitcoin" }),
  ];
  const ids = (list: WalletRow[]) => list.map((w) => w.id);

  it("keeps the pool or the wallets in profiles", () => {
    expect(ids(filterWallets(rows, { owner: "all", query: "" }))).toEqual(["a", "b", "c"]);
    expect(ids(filterWallets(rows, { owner: "pool", query: "" }))).toEqual(["b"]);
    expect(ids(filterWallets(rows, { owner: "assigned", query: "" }))).toEqual(["a", "c"]);
  });

  it("searches the label and the address, whatever the case", () => {
    expect(ids(filterWallets(rows, { owner: "all", query: "farm" }))).toEqual(["a"]);
    expect(ids(filterWallets(rows, { owner: "all", query: "0XE7D5" }))).toEqual(["b"]);
    expect(ids(filterWallets(rows, { owner: "pool", query: "cold" }))).toEqual([]);
    expect(ids(filterWallets(rows, { owner: "all", query: "  " }))).toEqual(["a", "b", "c"]);
  });

  it("sorts values exactly whatever their scale, and a missing one last", () => {
    const key = (raw: string, decimals: number) => usdSortKey({ raw, decimals }) ?? -1n;
    expect(key("1428000", 2)).toBe(key("14280", 0));
    expect(key("100000000000000000000001", 22)).toBeGreaterThan(key("1", 0));
    expect(key("999999", 6)).toBeLessThan(key("1", 0));
    expect(usdSortKey(null)).toBeNull();
  });
});
