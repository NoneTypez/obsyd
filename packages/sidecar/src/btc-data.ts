// Balances and history of Bitcoin wallets (N03, ADR 0054) from an Esplora API without a key (mempool.space by
// default). The core says where to ask and about which public P2WPKH addresses; the sidecar asks and hands back
// plain sums as digits. A transaction is summed for the wallet here, so a payout with thousands of outputs stays a
// short line. The core checks and stores every value.
import { fromNetwork, pacedFetch, params, url } from "./evm-data.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

/** Mainnet P2WPKH in its stored lower-case form: `bc1q` and 38 bech32 characters. */
const P2WPKH = /^bc1q[02-9ac-hj-np-z]{38}$/;
const TXID = /^[0-9a-f]{64}$/;
const MAX_ADDRESSES = 25;
/** Esplora's confirmed pages hold 25 transactions; a page with fewer is the last one. */
const PAGE = 25;

function address(value: unknown): string {
  if (typeof value !== "string" || !P2WPKH.test(value))
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function addressList(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_ADDRESSES)
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value.map(address);
}

function after(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || !TXID.test(value)) throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

/** A satoshi amount of a JSON number, as digits. */
function sats(value: unknown): bigint {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("malformed");
  return BigInt(value);
}

const base = (apiUrl: string) => apiUrl.replace(/\/+$/, "");

async function json(get: (target: string) => Promise<Response>, target: string): Promise<unknown> {
  const response = await get(target);
  if (!response.ok) throw new Error("status");
  return response.json();
}

function sums(body: unknown) {
  const chain = params(params(body).chain_stats);
  const mempool = params(params(body).mempool_stats);
  return {
    funded: sats(chain.funded_txo_sum).toString(),
    spent: sats(chain.spent_txo_sum).toString(),
    mempoolFunded: sats(mempool.funded_txo_sum).toString(),
    mempoolSpent: sats(mempool.spent_txo_sum).toString(),
  };
}

/** The value of the parts paid to or from the wallet (an input of a coinbase has no `prevout`). */
function paid(
  parts: unknown,
  wallet: string,
  ofPart: (part: Record<string, unknown>) => unknown,
): bigint {
  if (!Array.isArray(parts)) throw new Error("malformed");
  let total = 0n;
  for (const part of parts) {
    const output = ofPart(params(part));
    if (output === null || output === undefined) continue;
    const out = params(output);
    if (out.scriptpubkey_address === wallet) total += sats(out.value);
  }
  return total;
}

function transaction(raw: unknown, wallet: string) {
  const tx = params(raw);
  const status = params(tx.status);
  if (typeof tx.txid !== "string" || !TXID.test(tx.txid) || typeof status.confirmed !== "boolean")
    throw new Error("malformed");
  const time = status.confirmed ? Number(sats(status.block_time)) : null;
  return {
    txid: tx.txid,
    confirmed: status.confirmed,
    time,
    fee: sats(tx.fee).toString(),
    received: paid(tx.vout, wallet, (part) => part).toString(),
    spent: paid(tx.vin, wallet, (part) => part.prevout).toString(),
  };
}

function page(body: unknown, wallet: string) {
  if (!Array.isArray(body)) throw new Error("malformed");
  const items = body.map((raw) => transaction(raw, wallet));
  const confirmed = items.filter((item) => item.confirmed);
  const next = confirmed.length >= PAGE ? (confirmed.at(-1)?.txid ?? null) : null;
  return { items, next };
}

export function btcDataHandlers(): Record<string, Handler> {
  const get = pacedFetch();
  return {
    "btc.tip": async (raw) => {
      const apiUrl = url(params(raw).apiUrl);
      return fromNetwork(async () => {
        const response = await get(`${base(apiUrl)}/blocks/tip/height`);
        const text = response.ok ? (await response.text()).trim() : "";
        if (!/^\d{1,9}$/.test(text)) throw new Error("malformed");
        return { height: Number(text) };
      });
    },
    "btc.balances": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const wallets = addressList(p.addresses);
      return fromNetwork(async () => {
        const balances = [];
        for (const wallet of wallets)
          balances.push(sums(await json(get, `${base(apiUrl)}/address/${wallet}`)));
        return { balances };
      });
    },
    "btc.history": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const wallet = address(p.address);
      const last = after(p.after);
      const target = `${base(apiUrl)}/address/${wallet}/txs${last === null ? "" : `/chain/${last}`}`;
      return fromNetwork(async () => page(await json(get, target), wallet));
    },
  };
}
