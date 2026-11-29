import type { AdapterExchange, ExchangeRow } from "../exchanges-service";

// The exchanges of the reference (prototype data.js `EXCH`): six connected, OKX not responding, BingX and HTX not
// connected; values in cents of whole dollars. Times carry no zone, so they read as local time and show 21:42 on
// any machine, as the reference does.
const NOW = "2026-11-13T21:42:00";
/** The time of the reference data, 21:42 local (E04: the read of the balances tab). */
export const DEMO_UPDATED = NOW;
const EARLIER = "2026-11-13T20:58:00";

/** The wallets of the reference vault, the «of 112» of the coverage column. */
export const DEMO_WALLET_COUNT = 112;

function row(
  exchange: string,
  accounts: number,
  withAddress: number,
  cents: number,
  updatedAt: string,
): ExchangeRow {
  const status = updatedAt === NOW ? "ok" : "down";
  const usd = { raw: String(cents), decimals: 2 };
  return { exchange, accounts, withAddress, status, usd, updatedAt };
}

export function demoExchanges(): ExchangeRow[] {
  return [
    row("binance", 7, 41, 6240000, NOW),
    row("bybit", 4, 22, 3180000, NOW),
    row("kucoin", 3, 12, 1420000, NOW),
    row("gate", 3, 9, 860000, NOW),
    row("mexc", 2, 6, 410000, NOW),
    row("okx", 5, 18, 2210000, EARLIER),
  ];
}

/** What the reference connect dialog shows in its fields: fictional, the key cut as the prototype draws it. */
export const DEMO_FORM = {
  apiKey: "mx0vGLd5…p7Qa",
  // check:secrets-allow: the reference demo field, fictional
  apiSecret: "secret-demo-value",
  passphrase: "passphrase",
};

/** A fictional own exchange (E09b): not in the reference, offered by the stub core only with `adapter=acme`. */
export const DEMO_ADAPTER: AdapterExchange = {
  exchange: "adapter:acme-ex",
  name: "Acme Exchange",
  enabled: true,
};
