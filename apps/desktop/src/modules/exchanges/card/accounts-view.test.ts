import { describe, expect, it } from "vitest";
import type { AccountRow } from "../../../core/exchanges-service";
import { cellRights, findAccounts, rightStates } from "./accounts-view";

const row = (label: string, uid: string | null): AccountRow => ({
  id: label,
  kind: "sub",
  label,
  uid,
  rights: { read: true, spot: false, withdraw: false },
  wallets: 0,
  usd: null,
});

describe("the accounts tab (E03)", () => {
  it("finds accounts by label or UID, ignoring case and spaces", () => {
    const rows = [row("Farm 014 deposit", "48219875"), row("Main account", null)];
    expect(findAccounts(rows, "")).toEqual(rows);
    expect(findAccounts(rows, "  farm ").map((r) => r.label)).toEqual(["Farm 014 deposit"]);
    expect(findAccounts(rows, "9875").map((r) => r.label)).toEqual(["Farm 014 deposit"]);
    expect(findAccounts(rows, "nothing")).toEqual([]);
  });

  it("shows the allowed rights in the cell, withdrawal as a caution", () => {
    expect(cellRights({ read: true, spot: true, withdraw: true })).toEqual([
      { right: "read", caution: false },
      { right: "trade", caution: false },
      { right: "withdraw", caution: true },
    ]);
    expect(cellRights({ read: true, spot: null, withdraw: null })).toEqual([
      { right: "read", caution: false },
    ]);
  });

  it("tells allowed, refused and unreported rights apart in the dialog", () => {
    expect(rightStates({ read: true, spot: false, withdraw: null })).toEqual([
      { right: "read", state: "on" },
      { right: "trade", state: "off" },
      { right: "withdraw", state: "unknown" },
    ]);
  });
});
