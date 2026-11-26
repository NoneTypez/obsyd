import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoProfiles } from "./profiles-demo";
import { amountFor, type Draw, fitOf, parseAmount } from "./transfer-amount";
import {
  accountTokens,
  commonTokens,
  demoTransferWallets,
  demoWalletById,
  hasAddress,
  transferAccounts,
  walletTokens,
} from "./transfer-demo";

interface ProtoToken {
  sym: string;
  balance: number;
}
interface ProtoWallet {
  id: string;
  label: string;
  chain?: string;
  usd?: number;
}
interface Prototype {
  data: { wallets: ProtoWallet[]; exchanges: { id: string }[] };
  tx: {
    selection: (c: object, exchange: string | null) => { wallets: ProtoWallet[] };
    hasAddress: (wallet: ProtoWallet, exchange: string) => boolean;
    walletTokens: (wallet: ProtoWallet) => ProtoToken[];
    commonTokens: (wallets: ProtoWallet[]) => ProtoToken[];
    accounts: (exchange: string) => { id: string }[];
    accountTokens: (exchange: string, account: string) => ProtoToken[];
  };
  amount: {
    parse: (text: string, opt: object) => { ok: boolean; error?: string; kind?: string };
    plan: (p: object, rows: object[], opt: object) => { amount: number; status: string }[];
  };
}

// The prototype builds its transfers itself (data.js, txdata.js, amount.js): the stub must give the same.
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
const WORDS = ["all", "max"];
const pairs = (tokens: ProtoToken[]) => tokens.map((token) => [token.sym, token.balance]);

describe("the transfers of the reference (prototype txdata.js)", () => {
  const ours = demoTransferWallets();

  it("the wallets with their own address, per exchange", () => {
    for (const { id } of P.data.exchanges) {
      const theirs = P.data.wallets.filter((wallet) => P.tx.hasAddress(wallet, id));
      const here = ours.filter((wallet) => hasAddress(wallet, id));
      expect(
        here.map((w) => w.id),
        id,
      ).toEqual(theirs.map((w) => w.id));
    }
    expect(P.tx.selection({ src: "wallets", sel: "" }, "binance").wallets).toHaveLength(7);
  });

  it("what every wallet holds, and the tokens of a group by value", () => {
    for (const [at, wallet] of P.data.wallets.entries()) {
      const mine = ours[at];
      expect(mine?.id).toBe(wallet.id);
      if (mine)
        expect(pairs(walletTokens(mine)), wallet.id).toEqual(pairs(P.tx.walletTokens(wallet)));
    }
    const theirs = P.tx.selection({ src: "wallets", sel: "" }, "binance").wallets;
    const here = ours.filter((wallet) => hasAddress(wallet, "binance"));
    expect(commonTokens(here).map((t) => t.sym)).toEqual(
      P.tx.commonTokens(theirs).map((t) => t.sym),
    );
  });

  it("the wallets of profiles: one per network of the profile, its value split evenly", () => {
    const sel = "farm014,farm007,farm022";
    const theirs = P.tx.selection({ src: "profiles", sel }, null).wallets;
    const ids = sel
      .split(",")
      .flatMap((id) => demoProfiles("normal").find((p) => p.id === id)?.walletIds ?? []);
    const mine = ids.map((id) => demoWalletById(id));
    expect(mine).toEqual(
      theirs.map((w) => ({ id: w.id, chain: w.chain, label: w.label, usd: w.usd })),
    );
    expect(mine).toHaveLength(9);
    const many = demoProfiles("many")
      .slice(0, 5)
      .flatMap((p) => p.walletIds);
    const manyTheirs = P.tx.selection({ src: "profiles", sel: "*", state: "many" }, null).wallets;
    expect(many).toEqual(manyTheirs.slice(0, many.length).map((w) => w.id));
    for (const { id } of P.data.exchanges) {
      expect(
        mine.filter((w) => w && hasAddress(w, id)).map((w) => w?.id),
        id,
      ).toEqual(theirs.filter((w) => P.tx.hasAddress(w, id)).map((w) => w.id));
    }
  });

  it("what every account of every exchange can pay out", () => {
    for (const { id } of P.data.exchanges) {
      const accounts = transferAccounts(id);
      expect(
        accounts.map((a) => a.id),
        id,
      ).toEqual(P.tx.accounts(id).map((a) => a.id));
      for (const account of accounts) {
        expect(pairs(accountTokens(id, account.id)), `${id} ${account.id}`).toEqual(
          pairs(P.tx.accountTokens(id, account.id)),
        );
      }
    }
  });
});

describe("the smart amount of the reference (prototype amount.js)", () => {
  const TEXTS = [
    ...["0.5", "0,5", "25%", "100%", "0.002 - 0.15", "0.002–0.15", "10% - 30%", "all", "MAX"],
    ...["", "abc", "1..2", "5 - 10%", "0.15 - 0.002", "101%", "0", "0.123456789", "1 - 2 - 3"],
  ];

  it("understands every text as the prototype does", () => {
    for (const text of TEXTS) {
      const theirs = P.amount.parse(text, { words: WORDS, maxDecimals: 8 });
      const mine = parseAmount(text, WORDS, 8);
      const told = typeof mine === "string" ? mine : mine.kind;
      expect(told, JSON.stringify(text)).toBe(theirs.ok ? theirs.kind : theirs.error);
    }
  });

  it("gives every wallet the amount and the status of the prototype", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ id: `w${i}`, balance: (i % 7) * 0.31 }));
    for (const text of ["0.5", "25%", "0.002 - 0.15", "10% - 30%", "all"]) {
      for (const reserve of [0, 0.002]) {
        const parsed = parseAmount(text, WORDS, 8);
        if (typeof parsed === "string") throw new Error(parsed);
        const opt = { seed: 3, maxDecimals: 8, reserve };
        const theirs = P.amount.plan(P.amount.parse(text, { words: WORDS }), rows, opt);
        const mine = rows.map((row) => {
          const d: Draw = { roll: 3, key: row.id, maxDecimals: 8, reserve };
          const amount = amountFor(parsed, row.balance, d);
          return { amount, status: fitOf(parsed, amount, row.balance, reserve) };
        });
        expect(mine, `${text} reserve ${reserve}`).toEqual(
          theirs.map(({ amount, status }) => ({ amount, status })),
        );
      }
    }
  });
});
