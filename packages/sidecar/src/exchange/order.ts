// A spot order (E07, ADR 0064). The core decides the order; the sidecar writes it into the fields of each
// exchange's own API, exactly as the core reads them back from the request it signs (`signer/exchange/order.rs`):
// amounts and prices stay the core's decimal text, a market order of Bybit and OKX names the base unit, a Gate
// market buy spends the quote amount the core computed. HTX has no orders in v1 (its body is not signed, Q79).
import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { ExchangeId } from "./create.ts";
import type { Call } from "./read.ts";

export type OrderSide = "buy" | "sell";
export type OrderKind = "market" | "limit";

/** The order as the core sends it: the symbol in the exchange's form, amounts as plain decimal text. */
export interface OrderInput {
  symbol: string;
  side: OrderSide;
  kind: OrderKind;
  amount: string;
  price?: string;
  /** Our id of the order (letters and digits), so that a retried request is one order. */
  clientId: string;
}

/** What the exchange says: filled now, or placed on the book (or accepted without a fill report). */
export interface PlacedOrder {
  orderId: string;
  status: "filled" | "placed";
}

type Params = Record<string, string>;
type Build = (o: OrderInput, market: boolean, upper: (t: string) => string) => Params;

const withPrice = (o: OrderInput, name: string): Params =>
  o.price === undefined ? {} : { [name]: o.price };

const BUILD: Record<Exclude<ExchangeId, "htx">, { method: string; build: Build }> = {
  binance: {
    method: "privatePostOrder",
    build: (o, market, up) => ({
      symbol: o.symbol,
      side: up(o.side),
      type: up(o.kind),
      quantity: o.amount,
      ...withPrice(o, "price"),
      ...(market ? {} : { timeInForce: "GTC" }),
      newClientOrderId: o.clientId,
    }),
  },
  mexc: {
    method: "spotPrivatePostOrder",
    build: (o, _market, up) => ({
      symbol: o.symbol,
      side: up(o.side),
      type: up(o.kind),
      quantity: o.amount,
      ...withPrice(o, "price"),
      newClientOrderId: o.clientId,
    }),
  },
  bingx: {
    method: "spotV1PrivatePostTradeOrder",
    build: (o, market, up) => ({
      symbol: o.symbol,
      side: up(o.side),
      type: up(o.kind),
      quantity: o.amount,
      ...withPrice(o, "price"),
      ...(market ? {} : { timeInForce: "GTC" }),
      newClientOrderId: o.clientId,
    }),
  },
  bybit: {
    method: "privatePostV5OrderCreate",
    build: (o, market) => ({
      category: "spot",
      symbol: o.symbol,
      side: o.side === "buy" ? "Buy" : "Sell",
      orderType: market ? "Market" : "Limit",
      qty: o.amount,
      ...withPrice(o, "price"),
      ...(market ? { marketUnit: "baseCoin" } : {}),
      orderLinkId: o.clientId,
    }),
  },
  okx: {
    method: "privatePostTradeOrder",
    build: (o, market) => ({
      instId: o.symbol,
      tdMode: "cash",
      side: o.side,
      ordType: o.kind,
      sz: o.amount,
      ...withPrice(o, "px"),
      ...(market ? { tgtCcy: "base_ccy" } : {}),
      clOrdId: o.clientId,
    }),
  },
  kucoin: {
    method: "privatePostOrders",
    build: (o) => ({
      clientOid: o.clientId,
      side: o.side,
      symbol: o.symbol,
      type: o.kind,
      size: o.amount,
      ...withPrice(o, "price"),
    }),
  },
  gate: {
    method: "privateSpotPostOrders",
    build: (o, market) => ({
      currency_pair: o.symbol,
      side: o.side,
      type: o.kind,
      amount: o.amount,
      ...withPrice(o, "price"),
      time_in_force: market ? "ioc" : "gtc",
      text: `t-${o.clientId}`,
    }),
  },
};

/** The implicit ccxt method and its parameters for `order` on `id`; HTX is refused. */
export function orderCall(id: ExchangeId, order: OrderInput): { method: string; params: Params } {
  if (id === "htx") throw new RpcFailure(ErrorCode.OperationNotAllowed);
  const { method, build } = BUILD[id];
  return { method, params: build(order, order.kind === "market", (t) => t.toUpperCase()) };
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== ""
    ? value
    : typeof value === "number"
      ? String(value)
      : undefined;

function field(reply: unknown, ...path: (string | number)[]): unknown {
  let node = reply;
  for (const key of path) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string | number, unknown>)[key];
  }
  return node;
}

function placed(orderId: unknown, filled: boolean): PlacedOrder {
  const id = text(orderId);
  if (id === undefined) throw new RpcFailure(ErrorCode.ExchangeRefused);
  return { orderId: id, status: filled ? "filled" : "placed" };
}

/** Reads the exchange's answer to an order. An answer without an order id is a refusal. */
export function readPlaced(id: ExchangeId, reply: unknown): PlacedOrder {
  switch (id) {
    case "binance":
      return placed(field(reply, "orderId"), field(reply, "status") === "FILLED");
    case "mexc":
      return placed(field(reply, "orderId"), false);
    case "bingx":
      return placed(field(reply, "data", "orderId"), field(reply, "data", "status") === "FILLED");
    case "bybit":
      return placed(field(reply, "result", "orderId"), false);
    case "okx":
      if (field(reply, "data", 0, "sCode") !== "0") throw new RpcFailure(ErrorCode.ExchangeRefused);
      return placed(field(reply, "data", 0, "ordId"), false);
    case "kucoin":
      return placed(field(reply, "data", "orderId"), false);
    case "gate":
      return placed(field(reply, "id"), field(reply, "finish_as") === "filled");
    default:
      throw new RpcFailure(ErrorCode.OperationNotAllowed);
  }
}

/** Places `order` through the exchange's own API; the core signs it inside the run. */
export async function placeOrder(
  id: ExchangeId,
  call: Call,
  order: OrderInput,
): Promise<PlacedOrder> {
  const { method, params } = orderCall(id, order);
  return readPlaced(id, await call(method, params));
}
