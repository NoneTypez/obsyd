import { describe, expect, it } from "vitest";
import type { DepositRow } from "../../../../core/deposits-service";
import {
  csvReasonKey,
  findAddresses,
  isWaiting,
  refusalText,
  selectedIds,
  waitingCount,
  walletName,
  walletsOf,
} from "./addresses-view";

const row = (
  id: string,
  wallet: string,
  address: string | null,
  account = "Farm 040 deposit",
): DepositRow => ({
  id,
  walletId: `w-${id}`,
  wallet,
  walletAddress: `0xfictional${id}`,
  chain: "evm",
  accountId: "a6",
  account,
  network: "evm:42161",
  networkName: "Arbitrum",
  address,
  memo: null,
  source: address ? "manual" : null,
});

const ROWS = [
  row("d0", "Farm 014 · EVM", "0x4b19…70ae", "Farm 014 deposit"),
  row("d1", "", null),
  row("d2", "Farm 043 · EVM", null),
];

describe("the deposit addresses tab (E05)", () => {
  it("names a wallet by its label, else by its address", () => {
    expect(walletName(ROWS[0] as DepositRow)).toBe("Farm 014 · EVM");
    expect(walletName(ROWS[1] as DepositRow)).toBe("0xfictionald1");
  });

  it("counts and filters the wallets still without an address", () => {
    expect(isWaiting(ROWS[1] as DepositRow)).toBe(true);
    expect(waitingCount(ROWS)).toBe(2);
    expect(findAddresses(ROWS, "", "missing").map((r) => r.id)).toEqual(["d1", "d2"]);
    expect(findAddresses(ROWS, "", "all").map((r) => r.id)).toEqual(["d0", "d1", "d2"]);
  });

  it("searches wallets by name or address, in any case", () => {
    expect(findAddresses(ROWS, "farm 043", "all").map((r) => r.id)).toEqual(["d2"]);
    expect(findAddresses(ROWS, "FICTIONALD1", "all").map((r) => r.id)).toEqual(["d1"]);
    expect(findAddresses(ROWS, " ", "missing").map((r) => r.id)).toEqual(["d1", "d2"]);
  });

  it("names the wallets of the chosen rows once each, in the order of the rows", () => {
    const twice = { ...(ROWS[2] as DepositRow), id: "d3" };
    const wallets = walletsOf([...ROWS, twice], ["d3", "d2", "d0", "gone"]);
    expect(wallets).toEqual([ROWS[0]?.walletId, ROWS[2]?.walletId]);
  });

  it("clears only the selected rows that still have an address", () => {
    expect(selectedIds(ROWS, new Set(["d0", "d1", "gone"]))).toEqual(["d0"]);
  });

  it("maps the reasons and refusals of the core onto catalog sentences", () => {
    expect(csvReasonKey("unknownWallet")).toBe("ex.csv.reason.unknownWallet");
    expect(refusalText({ reason: "Taken", wallet: "Farm 007 · EVM" })).toEqual({
      key: "ex.ae.dup",
      vars: { wallet: "Farm 007 · EVM" },
    });
    expect(refusalText({ reason: "Format", wallet: null })).toEqual({
      key: "wl.error.text",
      vars: {},
    });
    expect(refusalText("Locked")).toEqual({ key: "wl.error.text", vars: {} });
  });
});
