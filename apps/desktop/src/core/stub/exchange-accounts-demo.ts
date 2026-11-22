import type { AccountRow, KeyRights } from "../exchanges-service";
import { seededRandom as rng } from "./fixtures";

// The accounts of the reference exchange card (prototype data.js `exAccounts`): the main account and six
// sub-accounts built by the same seeded generator, the long labels of the `long` state. Values in cents.
const BINANCE_TOTAL = 6240000;
const SUB_LABELS = [
  "Farm 014 deposit",
  "Farm 007 deposit",
  "Farm 022 deposit",
  "Farm 031 deposit",
  "Farm 009 deposit",
  "Farm 040 deposit",
];

type Right = "read" | "trade" | "withdraw";

const rightsOf = (perms: readonly Right[]): KeyRights => ({
  read: perms.includes("read"),
  spot: perms.includes("trade"),
  withdraw: perms.includes("withdraw"),
});

function account(
  id: string,
  kind: AccountRow["kind"],
  label: string,
  uid: string,
  perms: readonly Right[],
  wallets: number,
  cents: number,
): AccountRow {
  const usd = { raw: String(cents), decimals: 2 };
  return { id, kind, label, uid, rights: rightsOf(perms), wallets, usd };
}

function subAccounts(): AccountRow[] {
  return SUB_LABELS.map((label, i) => {
    const r = rng(2000 + i);
    const uid = String(48211000 + Math.round(r() * 8999));
    const perms: Right[] = i % 3 === 0 ? ["read", "trade"] : ["read"];
    const wallets = i === 5 ? 0 : 1 + (i % 2);
    return account(
      `a${i + 1}`,
      "sub",
      label,
      uid,
      perms,
      wallets,
      Math.round(300000 + r() * 900000),
    );
  });
}

/** The reference accounts: `normal` (main + six sub-accounts) or the three of `long`. */
export function demoAccounts(kind: "normal" | "long"): AccountRow[] {
  if (kind === "long") {
    return [
      account(
        "l0",
        "main",
        "Main account · operating balance for claims, sales and the quarterly rebalance",
        "48210937",
        ["read", "trade", "withdraw"],
        0,
        1820000,
      ),
      account(
        "l1",
        "sub",
        "Farm 014 deposit · Nebula Layer-2 retroactive claim profile, first wave, EU region",
        "482109371204",
        ["read", "trade"],
        2,
        1204000,
      ),
      account("l2", "sub", "Farm 022", "48211377", ["read"], 1, 540000),
    ];
  }
  const subs = subAccounts();
  const rest = subs.reduce((sum, a) => sum + Number(a.usd?.raw ?? 0), 0);
  const main = account(
    "a0",
    "main",
    "Main account",
    "48210937",
    ["read", "trade", "withdraw"],
    0,
    BINANCE_TOTAL - rest,
  );
  return [main, ...subs];
}
