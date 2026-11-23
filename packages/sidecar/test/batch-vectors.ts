// The signed reads of B01 (ADR 0067) as cases of `make-vectors.ts`, built from the same code the sidecar asks with:
// the withdrawal terms of ETH (`src/exchange/terms.ts`) and a lookup in the withdrawal history
// (`src/exchange/history.ts`) on each exchange with withdrawals. All values are fictional.
import type { ExchangeId } from "../src/exchange/create.ts";
import { historyCall } from "../src/exchange/history.ts";
import { termsCalls } from "../src/exchange/terms.ts";
import type { WithdrawCase } from "./withdraw-vectors.ts";

const EXCHANGES: ExchangeId[] = ["binance", "bybit", "okx", "kucoin", "gate", "mexc", "bingx"];
const LOOKUP = {
  coin: "ETH",
  clientId: "w0000000000000001",
  address: "0x00000000000000000000000000000000000E0601",
  amount: "0.25",
  since: 1_699_999_000_000,
};

/** `<exchange>-terms` (none for KuCoin: its terms are public) and `<exchange>-history`. */
export function batchCases(): WithdrawCase[] {
  const cases: WithdrawCase[] = [];
  for (const exchange of EXCHANGES) {
    for (const { method, params } of termsCalls(exchange, "ETH")) {
      cases.push({ name: `${exchange}-terms`, exchange, call: method, params });
    }
    const { method, params } = historyCall(exchange, LOOKUP);
    cases.push({ name: `${exchange}-history`, exchange, call: method, params });
  }
  return cases;
}
