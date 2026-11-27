// `ctx.exchange` on the host (PL07). `balances`: the core names the exchange's main account (`plugin_exchange_account`)
// and the host reads its spot balances as every exchange read goes (E01): ccxt with placeholders, each request signed
// by the core, which signs reads only. The account's id stays here. `depositAddress`: the target wallet's own address
// as the core keeps it (`plugin_deposit_address`) or null; the exchange itself is never asked for an address here.
import type { ExchangeBalance } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import { coreSign } from "../../core.ts";
import { isExchangeId } from "../../exchange/create.ts";
import { exchangeHandlers } from "../../exchange/handlers.ts";
import { coreRefusal, fieldsOf, refuse } from "./refusal.ts";

const CORE_TIMEOUT_MS = 10_000;
const NETWORK = /^(evm:[1-9][0-9]{0,15}|bitcoin|solana|cosmos|ton|sui)$/;

/** One balance read of an account, as `exchange.balance` takes it. */
export interface BalanceRead {
  readonly exchange: string;
  readonly account: string;
  readonly baseUrl?: string;
}

export type ReadBalances = (read: BalanceRead) => Promise<readonly ExchangeBalance[]>;

export interface ExchangeScope {
  readonly runId: string;
  readonly itemId: string;
  readonly core: CoreRequest;
  /** Test seam: the read of an account's balances; the E01 handler otherwise. */
  readonly readBalances?: ReadBalances | undefined;
}

/** The balances through the E01 handler, signed by the core. */
function handlerRead(core: CoreRequest): ReadBalances {
  const handler = exchangeHandlers(coreSign(core))["exchange.balance"];
  return async (read) => {
    const answer = (await handler?.(read)) as { balances?: ExchangeBalance[] } | undefined;
    return answer?.balances ?? refuse("network");
  };
}

async function ask(scope: ExchangeScope, method: string, fields: object): Promise<unknown> {
  try {
    const params = { runId: scope.runId, itemId: scope.itemId, ...fields };
    return await scope.core(method, params, CORE_TIMEOUT_MS);
  } catch (error) {
    throw coreRefusal(error);
  }
}

function exchangeOf(fields: Record<string, unknown>): string {
  if (!isExchangeId(fields.exchange)) return refuse("invalid");
  return fields.exchange;
}

export async function exchangeBalances(
  params: unknown,
  scope: ExchangeScope,
): Promise<readonly ExchangeBalance[]> {
  const { exchange: name, ...rest } = fieldsOf(params);
  if (Object.keys(rest).length > 0) refuse("invalid");
  const exchange = exchangeOf({ exchange: name });
  const answer = (await ask(scope, "plugin_exchange_account", { exchange })) as {
    account?: unknown;
    baseUrl?: unknown;
  } | null;
  if (typeof answer?.account !== "string") return refuse("network");
  const read: BalanceRead = {
    exchange,
    account: answer.account,
    ...(typeof answer.baseUrl === "string" ? { baseUrl: answer.baseUrl } : {}),
  };
  try {
    const balances = await (scope.readBalances ?? handlerRead(scope.core))(read);
    return balances.map(({ asset, free, locked }) => ({ asset, free, locked }));
  } catch (error) {
    throw coreRefusal(error);
  }
}

export async function depositAddress(
  params: unknown,
  scope: ExchangeScope,
): Promise<string | null> {
  const { exchange: name, network, ...rest } = fieldsOf(params);
  const exchange = exchangeOf({ exchange: name });
  if (Object.keys(rest).length > 0 || typeof network !== "string" || !NETWORK.test(network))
    refuse("invalid");
  const answer = await ask(scope, "plugin_deposit_address", { exchange, network });
  const address = (answer as { address?: unknown } | null)?.address;
  if (address !== null && typeof address !== "string") return refuse("network");
  return address as string | null;
}
