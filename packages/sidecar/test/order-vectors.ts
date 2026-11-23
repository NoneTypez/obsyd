import type { ExchangeId } from "../src/exchange/create.ts";
import { type OrderInput, orderCall } from "../src/exchange/order.ts";

/** A case of `make-vectors.ts`: the implicit ccxt method and its parameters. */
export interface OrderCase {
  name: string;
  exchange: ExchangeId;
  call: string;
  params: Record<string, string>;
}

// The spot orders of E07, exactly as the sidecar writes them (`src/exchange/order.ts`): a market sell, a market
// buy (Gate spends the quote amount) and a limit sell of each exchange with orders.
const ORDER_SYMBOLS: Record<string, string> = {
  binance: "ARBUSDT",
  bybit: "ARBUSDT",
  mexc: "ARBUSDT",
  okx: "ARB-USDT",
  kucoin: "ARB-USDT",
  bingx: "ARB-USDT",
  gate: "ARB_USDT",
};
const ORDERS: [string, Omit<OrderInput, "symbol">][] = [
  ["market-sell", { side: "sell", kind: "market", amount: "1000", clientId: "o0000000000000001" }],
  ["market-buy", { side: "buy", kind: "market", amount: "12.5", clientId: "o0000000000000002" }],
  [
    "limit-sell",
    { side: "sell", kind: "limit", amount: "1000", price: "0.83", clientId: "o0000000000000003" },
  ],
];
/** The order cases of the vectors: each exchange with orders, each order of `ORDERS`. */
export function orderCases(): OrderCase[] {
  const cases: OrderCase[] = [];
  for (const [exchange, symbol] of Object.entries(ORDER_SYMBOLS)) {
    for (const [kind, order] of ORDERS) {
      const { method, params } = orderCall(exchange as ExchangeId, { ...order, symbol });
      cases.push({
        name: `${exchange}-order-${kind}`,
        exchange: exchange as ExchangeId,
        call: method,
        params,
      });
    }
  }
  return cases;
}
