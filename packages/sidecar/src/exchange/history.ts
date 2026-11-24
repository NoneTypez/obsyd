// What became of one withdrawal (B01, ADR 0067; Q80 item 3), read from the account's withdrawal history: by the
// exchange's id of it when the request was answered; after a request that got no answer, by the core's id of the
// request where the exchange keeps it (Binance, BingX, OKX, Gate), otherwise by the address and the amount since
// the time of the request. Only the id and one status word go back: pending, confirmed or failed.
import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { ExchangeId } from "./create.ts";
import { decimal } from "./decimal.ts";
import type { Call } from "./read.ts";

export interface WithdrawalLookup {
  coin: string;
  /** The exchange's id of the withdrawal, when the request was answered. */
  id?: string;
  /** The core's id of the request. */
  clientId: string;
  address: string;
  amount: string;
  /** When the request was sent (ms since the epoch). */
  since: number;
}

export type WithdrawalStatus = "pending" | "confirmed" | "failed";

export type WithdrawalFound =
  | { found: false }
  | { found: true; id: string; status: WithdrawalStatus };

type Json = Record<string, unknown>;

function refused(): never {
  throw new RpcFailure(ErrorCode.ExchangeRefused);
}

function rows(value: unknown): Json[] {
  if (!Array.isArray(value)) refused();
  return value.filter((row): row is Json => typeof row === "object" && row !== null);
}

const json = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Json)
    : refused();

const text = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? String(value) : value;

/** How one exchange is asked for its history, lays out a row and names its statuses. */
interface Layout {
  method: string;
  params: (q: WithdrawalLookup) => Record<string, string | number>;
  rows: (answer: unknown) => Json[];
  id: string;
  /** The field that echoes the core's id of the request, where the exchange keeps one. */
  client?: string;
  address: string;
  amount: string;
  status: string;
  confirmed: string[];
  failed: string[];
}

const LAYOUTS: Record<Exclude<ExchangeId, "htx">, Layout> = {
  binance: {
    method: "sapiGetCapitalWithdrawHistory",
    params: (q) => ({ coin: q.coin, withdrawOrderId: q.clientId, startTime: q.since }),
    rows,
    id: "id",
    client: "withdrawOrderId",
    address: "address",
    amount: "amount",
    status: "status",
    confirmed: ["6"],
    failed: ["1", "3", "5"],
  },
  mexc: {
    method: "spotPrivateGetCapitalWithdrawHistory",
    params: (q) => ({ coin: q.coin, startTime: q.since }),
    rows,
    id: "id",
    address: "address",
    amount: "amount",
    status: "status",
    confirmed: ["7"],
    failed: ["8", "9"],
  },
  bingx: {
    method: "spotV3PrivateGetCapitalWithdrawHistory",
    params: (q) => ({ coin: q.coin, startTime: q.since }),
    rows: (answer) => rows(Array.isArray(answer) ? answer : json(answer).data),
    id: "id",
    client: "withdrawOrderId",
    address: "address",
    amount: "amount",
    status: "status",
    confirmed: ["6"],
    failed: ["3", "5"],
  },
  bybit: {
    method: "privateGetV5AssetWithdrawQueryRecord",
    params: (q) => ({ coin: q.coin, startTime: q.since }),
    rows: (answer) => rows(json(json(answer).result).rows),
    id: "withdrawId",
    address: "toAddress",
    amount: "amount",
    status: "status",
    confirmed: ["success", "BlockchainConfirmed"],
    failed: ["CancelByUser", "Reject", "Fail"],
  },
  okx: {
    method: "privateGetAssetWithdrawalHistory",
    params: (q) => ({ ccy: q.coin, clientId: q.clientId }),
    rows: (answer) => rows(json(answer).data),
    id: "wdId",
    client: "clientId",
    address: "to",
    amount: "amt",
    status: "state",
    confirmed: ["2"],
    failed: ["-1", "-2"],
  },
  kucoin: {
    method: "privateGetWithdrawals",
    params: (q) => ({ currency: q.coin, startAt: q.since }),
    rows: (answer) => rows(json(json(answer).data).items),
    id: "id",
    address: "address",
    amount: "amount",
    status: "status",
    confirmed: ["SUCCESS"],
    failed: ["FAILURE"],
  },
  gate: {
    method: "privateWalletGetWithdrawals",
    params: (q) => ({ currency: q.coin, from: Math.floor(q.since / 1000) }),
    rows,
    id: "id",
    client: "withdraw_order_id",
    address: "address",
    amount: "amount",
    status: "status",
    confirmed: ["DONE", "BCODE"],
    failed: ["CANCEL", "FAIL", "INVALID"],
  },
};

/** Whether a history row is the withdrawal looked up. */
function isIt(layout: Layout, q: WithdrawalLookup, row: Json): boolean {
  if (q.id !== undefined) return text(row[layout.id]) === q.id;
  if (layout.client !== undefined) return row[layout.client] === q.clientId;
  const address = row[layout.address];
  const amount = text(row[layout.amount]);
  return (
    typeof address === "string" &&
    address.toLowerCase() === q.address.toLowerCase() &&
    decimal(amount) === decimal(q.amount)
  );
}

function statusOf(layout: Layout, row: Json): WithdrawalStatus {
  const status = String(text(row[layout.status]));
  if (layout.confirmed.includes(status)) return "confirmed";
  if (layout.failed.includes(status)) return "failed";
  return "pending";
}

/** The implicit ccxt method and its parameters that read the history for `q` on `id`; HTX is refused. */
export function historyCall(
  id: ExchangeId,
  q: WithdrawalLookup,
): { method: string; params: Record<string, string | number> } {
  if (id === "htx") throw new RpcFailure(ErrorCode.OperationNotAllowed);
  return { method: LAYOUTS[id].method, params: LAYOUTS[id].params(q) };
}

/** The withdrawal of `q` in the history of the account, or not found. */
export async function findWithdrawal(
  id: ExchangeId,
  call: Call,
  q: WithdrawalLookup,
): Promise<WithdrawalFound> {
  const { method, params } = historyCall(id, q);
  const layout = LAYOUTS[id as Exclude<ExchangeId, "htx">];
  const row = layout
    .rows(await call(method, params))
    .find((candidate) => isIt(layout, q, candidate));
  if (row === undefined) return { found: false };
  const found = text(row[layout.id]);
  if (typeof found !== "string" || found === "") refused();
  return { found: true, id: found, status: statusOf(layout, row) };
}
