import { describe, expect, it } from "vitest";
import type { WalletRow } from "../../core/wallets-service";
import { filterWallets, shortAddress } from "./wallets-view";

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
});
