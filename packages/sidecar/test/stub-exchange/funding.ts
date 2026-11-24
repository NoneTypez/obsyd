// The funding account of OKX and KuCoin in the stub exchange (E10, ADR 0068). Both exchanges pay a withdrawal only
// from the funding account, so the stub keeps it: it starts as the recorded funding answer, a transfer from trading
// adds to it, a withdrawal takes from it, and a withdrawal over what it holds gets the exchange's recorded refusal
// («insufficient balance»). The funding read answers what it holds now, in the exchange's shape.
import type { ExchangeId, Incoming } from "./verify.ts";

interface Answer {
  status: number;
  body: unknown;
}

interface Recorded {
  answers: Record<string, unknown>;
  withdrawRoute?: string;
  withdrawRejected?: Answer;
}

const SCALE = 18;
const UNIT = 10n ** BigInt(SCALE);

function units(text: string): bigint {
  const [whole = "0", fraction = ""] = text.split(".");
  return BigInt(whole) * UNIT + BigInt(fraction.padEnd(SCALE, "0").slice(0, SCALE));
}

function decimal(value: bigint): string {
  const fraction = (value % UNIT).toString().padStart(SCALE, "0").replace(/0+$/, "");
  return fraction === "" ? `${value / UNIT}` : `${value / UNIT}.${fraction}`;
}

/** Per coin: what is free, and what is in orders as recorded. */
type Ledger = Map<string, { free: bigint; locked: string }>;
const LEDGERS = new Map<ExchangeId, Ledger>();

/** Coin, free, locked. */
type Row = [string, string, string];

const FORMS = {
  okx: {
    read: "GET /api/v5/asset/balances",
    transfer: "POST /api/v5/asset/transfer",
    rows: (answer: unknown) => (answer as { data: { ccy: string; availBal: string }[] }).data,
    coin: "ccy",
    amount: "amt",
    free: "availBal",
    locked: "frozenBal",
    answer: (rows: Row[]) => ({
      code: "0",
      msg: "",
      data: rows.map(([ccy, free, locked]) => ({
        ccy,
        availBal: free,
        bal: free,
        frozenBal: locked,
      })),
    }),
  },
  kucoin: {
    read: "GET /api/v1/accounts?type=main",
    transfer: "POST /api/v3/accounts/universal-transfer",
    rows: (answer: unknown) => (answer as { data: { currency: string; available: string }[] }).data,
    coin: "currency",
    amount: "amount",
    free: "available",
    locked: "holds",
    answer: (rows: Row[]) => ({
      code: "200000",
      data: rows.map(([currency, free, locked], n) => ({
        id: `5bd6e9286d99522a52e459${String(n).padStart(2, "0")}`,
        currency,
        type: "main",
        balance: free,
        available: free,
        holds: locked,
      })),
    }),
  },
} as const;

function ledgerOf(id: "okx" | "kucoin", recorded: Recorded): Ledger {
  let ledger = LEDGERS.get(id);
  if (ledger === undefined) {
    const form = FORMS[id];
    const rows = form.rows(recorded.answers[form.read]) as unknown as Record<string, string>[];
    ledger = new Map(
      rows.map((row) => [
        row[form.coin] ?? "",
        { free: units(row[form.free] ?? "0"), locked: row[form.locked] ?? "0" },
      ]),
    );
    LEDGERS.set(id, ledger);
  }
  return ledger;
}

/** The stub's answer about the funding account, or `undefined` when the request is not about it. */
export function fundingAnswer(
  id: ExchangeId,
  incoming: Incoming,
  recorded: Recorded,
): Answer | undefined {
  if (id !== "okx" && id !== "kucoin") return undefined;
  const form = FORMS[id];
  const route = `${incoming.method} ${incoming.url.pathname}`;
  const ledger = ledgerOf(id, recorded);
  if (`${route}${incoming.url.search}` === form.read) {
    const rows = [...ledger].map(([coin, held]): Row => [coin, decimal(held.free), held.locked]);
    return { status: 200, body: form.answer(rows) };
  }
  const withdrawal = route === recorded.withdrawRoute;
  if (route !== form.transfer && !withdrawal) return undefined;
  const body = JSON.parse(incoming.body) as Record<string, string>;
  const coin = body[form.coin] ?? "";
  const amount = units(body[form.amount] ?? "0");
  const held = ledger.get(coin) ?? { free: 0n, locked: "0" };
  if (route === form.transfer) {
    ledger.set(coin, { ...held, free: held.free + amount });
    return { status: 200, body: recorded.answers[form.transfer] };
  }
  if (amount > held.free) return recorded.withdrawRejected;
  ledger.set(coin, { ...held, free: held.free - amount });
  return undefined;
}
