import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoAccounts } from "./exchange-accounts-demo";

interface PrototypeAccount {
  id: string;
  kind: "main" | "sub";
  label: string;
  uid: string;
  perms: string[];
  wallets: number;
  usd: number;
}
interface PrototypeData {
  exAccounts: { normal: PrototypeAccount[]; long: PrototypeAccount[] };
}

// The prototype builds its demo accounts itself (data.js); the stub must give the very same rows.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const asRow = (a: PrototypeAccount) => ({
  id: a.id,
  kind: a.kind,
  label: a.label,
  uid: a.uid,
  rights: {
    read: a.perms.includes("read"),
    spot: a.perms.includes("trade"),
    withdraw: a.perms.includes("withdraw"),
  },
  wallets: a.wallets,
  usd: { raw: String(a.usd), decimals: 2 },
});

describe("the reference accounts of an exchange card (E03)", () => {
  it("are the prototype's own, in both states", () => {
    const data = prototypeData();
    expect(demoAccounts("normal")).toEqual(data.exAccounts.normal.map(asRow));
    expect(demoAccounts("long")).toEqual(data.exAccounts.long.map(asRow));
  });
});
