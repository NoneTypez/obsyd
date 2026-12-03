import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoWalletPanel } from "./wallet-panel-demo";

interface PrototypeToken {
  sym: string;
  amount: number;
  cents: number;
  usd: number;
}
interface PrototypeTx {
  t: string;
  dir: "in" | "out";
  sym: string;
  amount: number;
  fee: number;
  st: "ok" | "failed";
}
type Data = { walletTokens: PrototypeToken[]; walletHistory: PrototypeTx[] };

// The panel of the reference shows the first wallet with these tokens and this history (prototype data.js).
function prototypeData(): Data {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: Data } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

// Two places hold every demo amount exactly; a fee has four.
const hundredths = (n: number) => ({ raw: String(Math.round(n * 100)), decimals: 2 });
const network = { network: "evm:1", networkName: "Ethereum" };

describe("the demo panel of the reference (W02)", () => {
  const data = prototypeData();

  it("gives the tokens of the prototype on one network", () => {
    expect(demoWalletPanel().tokens).toEqual(
      data.walletTokens.map((x) => ({
        ...network,
        asset: x.sym,
        amount: hundredths(x.amount),
        price: { raw: String(x.cents), decimals: 2 },
        usd: { raw: String(x.usd), decimals: 2 },
        // The prototype has no found tokens (W11): every row is the native coin or a listed token.
        found: null,
      })),
    );
  });

  it("gives the history of the prototype, an incoming entry without a fee", () => {
    expect(demoWalletPanel().history).toEqual(
      data.walletHistory.map((h, i) => ({
        ...network,
        hash: `0x${String(i + 1).padStart(64, "0")}`,
        // The reference shows UTC times; zone-less local times show the same on any machine.
        at: h.t.replace(/Z$/, ""),
        direction: h.dir,
        asset: h.sym,
        amount: hundredths(h.amount),
        fee: h.fee === 0 ? null : { raw: String(Math.round(h.fee * 10_000)), decimals: 4 },
        status: h.st === "ok" ? "confirmed" : "failed",
      })),
    );
  });
});
