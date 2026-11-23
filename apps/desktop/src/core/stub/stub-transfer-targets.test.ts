import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { TransferTarget } from "../transfers-service";
import { demoTargets } from "./stub-transfer-targets";
import { createStubTransfers } from "./stub-transfers";
import { demoWallets } from "./wallets-demo";

interface ProtoState {
  state: "ok" | "disabled";
  reason: string;
  missing: number;
}
interface Prototype {
  data: { exchanges: { id: string }[] };
  tx: {
    selection: (c: object) => { wallets: object[] };
    exchangeState: (exchange: object, wallets: object[], direction: string) => ProtoState;
  };
}

// The prototype decides what a submenu says (txdata.js `T.exchangeState`): the stub must say the same.
function prototype(): Prototype {
  const folder = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype");
  const context: { window: { OBSYD?: Prototype } } = { window: {} };
  for (const file of ["data.js", "txdata.js"]) {
    runInNewContext(readFileSync(join(folder, file), "utf8"), context);
  }
  const proto = context.window.OBSYD;
  if (!proto) throw new Error("the prototype has no data");
  return proto;
}

const P = prototype();
const said = (row: TransferTarget | undefined) =>
  row?.state === "ok" ? { state: "ok", reason: "", missing: row.missing } : row;

describe("the exchange submenus of the reference (prototype `T.exchangeState`)", () => {
  const cases: [string, string][] = [
    ["normal", "w0,w1,w2"],
    ["normal", "w3"],
    ["normal", "w0,w2,w7"],
    ["many", "*"],
  ];
  it.each(cases)("%s wallets %s: every exchange, both directions", (state, sel) => {
    const theirs = P.tx.selection({ src: "wallets", state, sel }).wallets;
    const all = demoWallets(state === "many" ? "many" : "normal").map((wallet) => wallet.id);
    const found = demoTargets(sel === "*" ? all : sel.split(","));
    for (const direction of ["deposit", "withdraw"] as const) {
      for (const exchange of P.data.exchanges) {
        const want = P.tx.exchangeState(exchange, theirs, direction);
        const row = found[direction].find((candidate) => candidate.id === exchange.id);
        const expected =
          want.state === "ok"
            ? { state: "ok", reason: "", missing: want.missing }
            : { id: exchange.id, state: want.reason, missing: want.missing };
        expect(said(row), `${direction} ${exchange.id}`).toMatchObject(expected);
      }
    }
  });

  it("what the reference menu of three wallets shows", async () => {
    const found = await createStubTransfers().targets(["w0", "w1", "w2"]);
    const notes = (rows: TransferTarget[]) =>
      Object.fromEntries(rows.map((row) => [row.name, `${row.state} ${row.missing}`]));
    expect(notes(found.deposit)).toEqual({
      ...{ Binance: "ok 1", Bybit: "ok 1", KuCoin: "ok 2", Gate: "ok 2" },
      ...{ MEXC: "noAddress 3", OKX: "ok 0", BingX: "notConnected 0", HTX: "notConnected 0" },
    });
    expect(notes(found.withdraw).OKX).toBe("notResponding 0");
  });
});

describe("a transfer of the wallets of the long list (reference state `many`)", () => {
  it("counts the 1 200 wallets: who has no address, who has not enough", async () => {
    const ids = demoWallets("many").map((wallet) => wallet.id);
    const service = createStubTransfers();
    const scope = { direction: "deposit" as const, exchange: "binance", walletIds: ids };
    const options = await service.options({ ...scope, accountId: null });
    expect(options.wallets).toBe(1200);
    const plan = await service.plan({
      ...scope,
      accountId: null,
      token: "USDC",
      amount: "10% - 30%",
      roll: 1,
    });
    expect([plan.noAddress, plan.short]).toEqual([630, 179]);
  });
});
