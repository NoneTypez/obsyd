import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { BatchRequest } from "../batch-service";
import { dynamicBatch, staticBatch } from "./batch-demo";

interface ProtoWallet {
  id: string;
  label: string;
}
interface ProtoOp {
  from: string;
  toAddr: string;
  amountCents: number;
  gasCents: number;
}
interface Prototype {
  data: { batch: { ops: ProtoOp[]; skipped: { label: string; reason: string }[] } };
  tx: {
    selection: (c: object, exchange: string | null) => { wallets: ProtoWallet[] };
    hasAddress: (wallet: ProtoWallet, exchange: string) => boolean;
    walletBalance: (wallet: ProtoWallet, sym: string) => number;
    accountBalance: (exchange: string, account: string, sym: string) => number;
    depositAddress: (wallet: ProtoWallet, exchange: string) => string;
    walletAddress: (wallet: ProtoWallet) => string;
    usdCents: (sym: string, amount: number) => number;
    decimals: (sym: string) => number;
    reserve: (sym: string) => number;
  };
  amount: {
    parse: (text: string, opt: object) => object;
    plan: (p: object, rows: object[], opt: object) => { amount: number; status: string }[];
  };
}

// The prototype prepares its batch itself (screens/batch.js `prepare` over data.js, txdata.js, amount.js): the
// stub must give the same operations, addresses and amounts.
function prototype(): Prototype {
  const folder = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype");
  const context: { window: { OBSYD?: Prototype } } = { window: {} };
  for (const file of ["data.js", "txdata.js", "amount.js"]) {
    runInNewContext(readFileSync(join(folder, file), "utf8"), context);
  }
  const proto = context.window.OBSYD;
  if (!proto) throw new Error("the prototype has no data");
  return proto;
}

const P = prototype();
const request = (extra: Partial<BatchRequest>): BatchRequest => ({
  direction: "deposit",
  exchange: "binance",
  walletIds: null,
  accountId: null,
  token: "ETH",
  amount: "",
  roll: 1,
  limits: { maxUsd: "5000", maxOperations: 20 },
  ...extra,
});

/** The operations batch.js `prepare` makes of a transfer: (to, amount, usd cents). */
function theirs(dir: "deposit" | "withdraw", sel: string, sym: string, amt: string) {
  const deposit = dir === "deposit";
  const wallets = P.tx.selection({ sel, src: "wallets" }, null).wallets;
  const parsed = P.amount.parse(amt, { words: ["all", "max"], maxDecimals: P.tx.decimals(sym) });
  const avail = deposit ? 0 : P.tx.accountBalance("binance", "main", sym);
  const send = deposit ? wallets.filter((w) => P.tx.hasAddress(w, "binance")) : wallets;
  const rows = send.map((w) => ({
    id: w.id,
    balance: deposit ? P.tx.walletBalance(w, sym) : avail,
  }));
  const reserve = deposit ? P.tx.reserve(sym) : 0;
  const plan = P.amount.plan(parsed, rows, { seed: 1, maxDecimals: P.tx.decimals(sym), reserve });
  return send
    .map((w, i) => ({ w, r: plan[i] }))
    .filter(({ r }) => r?.status === "ok")
    .map(({ w, r }) => {
      const amount = r?.amount ?? 0;
      const to = deposit ? P.tx.depositAddress(w, "binance") : P.tx.walletAddress(w);
      return [to, amount, P.tx.usdCents(sym, amount)];
    });
}

const ours = (preview: ReturnType<typeof dynamicBatch>) =>
  preview.ops.map((op) => [
    op.to,
    Number(op.amount.raw) / 10 ** op.amount.decimals,
    Number(op.usd.raw),
  ]);

describe("the batch of the reference (prototype screens/batch.js)", () => {
  it("the twelve static operations and the three skipped wallets of data.js", () => {
    const preview = staticBatch(request({}));
    const proto = P.data.batch.ops;
    expect(
      preview.ops.map((op) => [op.from, op.to, Number(op.usd.raw), Number(op.feeUsd.raw)]),
    ).toEqual(proto.map((op) => [op.from, op.toAddr, op.amountCents, op.gasCents]));
    expect(preview.ops[0]?.amount).toEqual({ raw: "874", decimals: 4 });
    expect(preview.skipped.map((skip) => [skip.label, skip.reason])).toEqual(
      P.data.batch.skipped.map((skip) => [skip.label, skip.reason]),
    );
  });

  it("a deposit of a random range from four wallets, one of them without an address", () => {
    const sel = "w0,w3,w5,w8";
    const preview = dynamicBatch(request({ walletIds: sel.split(","), amount: "0.002 - 0.15" }));
    expect(ours(preview)).toEqual(theirs("deposit", sel, "ETH", "0.002 - 0.15"));
    expect(preview.ops).toHaveLength(3);
    expect(preview.skipped.map((skip) => skip.reason)).toContain("noAddress");
  });

  it("a withdrawal of a random range to three wallets", () => {
    const sel = "w0,w3,w5";
    const preview = dynamicBatch(
      request({
        direction: "withdraw",
        walletIds: sel.split(","),
        token: "USDC",
        amount: "100 - 400",
      }),
    );
    expect(ours(preview)).toEqual(theirs("withdraw", sel, "USDC", "100 - 400"));
    expect(preview.ops).toHaveLength(3);
    expect(preview.ops[0]?.from).toBe("Binance · Main account");
  });
});
