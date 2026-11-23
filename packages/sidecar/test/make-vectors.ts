// Test vectors for the exchange signing schemes of the core (T00f, ADR 0028; E01, ADR 0059), taken from UNMODIFIED ccxt.
// For each case: `input` is the request the core receives (ccxt with placeholders, as the sidecar sends it);
// `expected` is the request ccxt itself signs with the fictional credentials below. The core must turn
// `input` into `expected`. Run: `node packages/sidecar/test/make-vectors.ts` (writes the JSON next to the
// Rust code). All keys are fictional.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createExchange, type ExchangeId } from "../src/exchange/create.ts";
import { type CoreSign, delegateSigning, type WireRequest } from "../src/exchange/delegate.ts";
import { useKucoinV3 } from "../src/exchange/deposit.ts";
import { type OrderInput, orderCall } from "../src/exchange/order.ts";

export const FICTIONAL = {
  apiKey: "fictional-api-key-0001",
  secret: "fictional-exchange-secret-0001",
  passphrase: "fictional-passphrase-01",
};
const NONCE = 1_700_000_000_000;
const BASE = "https://api.example.test";

interface Case {
  name: string;
  exchange: ExchangeId;
  /** The implicit API method of ccxt. */
  call: string;
  params: Record<string, string>;
}

const CASES: Case[] = [
  { name: "binance-get", exchange: "binance", call: "privateGetAccount", params: {} },
  {
    name: "binance-post",
    exchange: "binance",
    call: "privatePostOrder",
    params: {
      symbol: "BTCUSDT",
      side: "BUY",
      type: "LIMIT",
      quantity: "0.001",
      price: "10000",
      timeInForce: "GTC",
      newClientOrderId: "obsyd-vector-1",
    },
  },
  {
    name: "bybit-get",
    exchange: "bybit",
    call: "privateGetV5AccountWalletBalance",
    params: { accountType: "UNIFIED" },
  },
  {
    name: "bybit-post",
    exchange: "bybit",
    call: "privatePostV5OrderCreate",
    params: {
      category: "spot",
      symbol: "BTCUSDT",
      side: "Buy",
      orderType: "Limit",
      qty: "0.001",
      price: "10000",
    },
  },
  { name: "okx-get", exchange: "okx", call: "privateGetAccountBalance", params: { ccy: "BTC" } },
  {
    name: "okx-post",
    exchange: "okx",
    call: "privatePostTradeOrder",
    params: {
      instId: "BTC-USDT",
      tdMode: "cash",
      side: "buy",
      ordType: "limit",
      sz: "0.001",
      px: "10000",
    },
  },
  {
    name: "kucoin-get",
    exchange: "kucoin",
    call: "privateGetAccounts",
    params: { type: "trade" },
  },
  {
    name: "kucoin-post",
    exchange: "kucoin",
    call: "privatePostOrders",
    params: {
      clientOid: "obsyd-vector-1",
      side: "buy",
      symbol: "BTC-USDT",
      type: "limit",
      size: "0.001",
      price: "10000",
    },
  },
  {
    name: "gate-get",
    exchange: "gate",
    call: "privateSpotGetAccounts",
    params: { currency: "BTC" },
  },
  {
    name: "gate-post",
    exchange: "gate",
    call: "privateSpotPostOrders",
    params: {
      currency_pair: "BTC_USDT",
      side: "buy",
      type: "limit",
      amount: "0.001",
      price: "10000",
      text: "t-obsyd-vector-1",
    },
  },
  { name: "mexc-get", exchange: "mexc", call: "spotPrivateGetAccount", params: {} },
  {
    name: "mexc-post",
    exchange: "mexc",
    call: "spotPrivatePostOrder",
    params: {
      symbol: "BTCUSDT",
      side: "BUY",
      type: "LIMIT",
      quantity: "0.001",
      price: "10000",
    },
  },
  { name: "bingx-get", exchange: "bingx", call: "spotV1PrivateGetAccountBalance", params: {} },
  {
    name: "bingx-post",
    exchange: "bingx",
    call: "spotV1PrivatePostTradeOrder",
    params: {
      symbol: "BTC-USDT",
      side: "BUY",
      type: "LIMIT",
      quantity: "0.001",
      price: "10000",
    },
  },
  {
    name: "htx-get",
    exchange: "htx",
    call: "spotPrivateGetV1AccountAccountsAccountIdBalance",
    params: { "account-id": "100009" },
  },
  {
    name: "htx-post",
    exchange: "htx",
    call: "spotPrivatePostV1OrderOrdersOrderIdSubmitcancel",
    params: { "order-id": "59378", symbol: "btcusdt" },
  },
  // The deposit address reads of E05, as the sidecar asks them (`src/exchange/deposit.ts`).
  {
    name: "binance-deposit",
    exchange: "binance",
    call: "sapiGetCapitalDepositAddress",
    params: { coin: "ETH", network: "ARBITRUM" },
  },
  {
    name: "bybit-deposit",
    exchange: "bybit",
    call: "privateGetV5AssetDepositQueryAddress",
    params: { coin: "ETH", chainType: "ARBI" },
  },
  {
    name: "okx-deposit",
    exchange: "okx",
    call: "privateGetAssetDepositAddress",
    params: { ccy: "ETH" },
  },
  {
    name: "kucoin-deposit",
    exchange: "kucoin",
    call: "privateGetDepositAddresses",
    params: { currency: "ETH", chain: "arbitrum" },
  },
  {
    name: "gate-deposit",
    exchange: "gate",
    call: "privateWalletGetDepositAddress",
    params: { currency: "ETH" },
  },
  {
    name: "mexc-deposit",
    exchange: "mexc",
    call: "spotPrivateGetCapitalDepositAddress",
    params: { coin: "ETH", network: "ARB" },
  },
  {
    name: "bingx-deposit",
    exchange: "bingx",
    call: "walletsV1PrivateGetCapitalDepositAddress",
    params: { coin: "ETH" },
  },
  {
    name: "htx-deposit",
    exchange: "htx",
    call: "spotPrivateGetV2AccountDepositAddress",
    params: { currency: "eth" },
  },
];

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
for (const [exchange, symbol] of Object.entries(ORDER_SYMBOLS)) {
  for (const [kind, order] of ORDERS) {
    const { method, params } = orderCall(exchange as ExchangeId, { ...order, symbol });
    CASES.push({
      name: `${exchange}-order-${kind}`,
      exchange: exchange as ExchangeId,
      call: method,
      params,
    });
  }
}

class Captured extends Error {
  readonly request: WireRequest;
  constructor(request: WireRequest) {
    super("captured");
    this.request = request;
  }
}

type Callable = Record<string, unknown> & { nonce: () => number };

async function signWith(c: Case, delegated: boolean): Promise<WireRequest> {
  const created = createExchange(c.exchange, BASE);
  if (c.name === "kucoin-deposit") useKucoinV3(created);
  const exchange = created as unknown as Callable;
  if (delegated) {
    const sign: CoreSign = async (call) => {
      throw new Captured(call.request);
    };
    delegateSigning(exchange, { exchange: c.exchange, account: "vector", sign });
  } else {
    Object.assign(exchange, {
      apiKey: FICTIONAL.apiKey,
      secret: FICTIONAL.secret,
      password: FICTIONAL.passphrase,
    });
    exchange.fetch = async (
      url: string,
      method: string,
      headers?: Record<string, string>,
      body?: string,
    ) => {
      throw new Captured({ method, url, headers: { ...(headers ?? {}) }, body: body ?? null });
    };
  }
  exchange.nonce = () => NONCE;
  try {
    await (exchange[c.call] as (params: object) => Promise<unknown>)({ ...c.params });
  } catch (error) {
    if (error instanceof Captured) return error.request;
    throw error;
  }
  throw new Error(`${c.name}: no request was made`);
}

export async function makeVectors() {
  const cases = [];
  for (const c of CASES) {
    cases.push({
      name: c.name,
      exchange: c.exchange,
      input: await signWith(c, true),
      expected: await signWith(c, false),
    });
  }
  return cases;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const out = join(
    here,
    "..",
    "..",
    "..",
    "apps",
    "desktop",
    "src-tauri",
    "src",
    "signer",
    "exchange",
    "vectors.json",
  );
  const vectors = { ccxt: "4.5.92", credentials: FICTIONAL, cases: await makeVectors() };
  writeFileSync(out, `${JSON.stringify(vectors, null, 2)}\n`);
  console.log(`wrote ${vectors.cases.length} vectors to ${out}`);
}
