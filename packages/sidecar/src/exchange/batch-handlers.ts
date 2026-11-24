// The exchange reads of a batch (B01, ADR 0067; Q80 items 2 and 3): `exchange.withdrawTerms` (the fee, the minimum,
// the step of an amount and whether the exchange pays out, for one coin in one network) and `exchange.withdrawal`
// (what became of one withdrawal, from the account's history). Both are reads the core signs outside a run.
import { ErrorCode, type Handler, RpcFailure } from "../rpc.ts";
import { createExchange } from "./create.ts";
import type { CoreSign } from "./delegate.ts";
import { classify } from "./errors.ts";
import {
  AMOUNT,
  KEYS,
  type Params,
  parseDeposit,
  parseParams,
  signedExchange,
} from "./handlers.ts";
import { findWithdrawal, type WithdrawalLookup } from "./history.ts";
import { caller } from "./read.ts";
import { readWithdrawTerms } from "./terms.ts";

const LOOKUP_KEYS = new Set([...KEYS, "lookup"]);

/** The withdrawal looked up by `exchange.withdrawal`, checked field by field. */
function parseLookup(raw: unknown): WithdrawalLookup {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { coin, id, clientId, address, amount, since, ...rest } = raw as Record<string, unknown>;
  const ok =
    Object.keys(rest).length === 0 &&
    typeof coin === "string" &&
    /^[A-Z0-9]{1,20}$/.test(coin) &&
    (id === undefined || (typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id))) &&
    typeof clientId === "string" &&
    /^[a-z0-9]{8,24}$/.test(clientId) &&
    typeof address === "string" &&
    /^[A-Za-z0-9_-]{20,120}$/.test(address) &&
    typeof amount === "string" &&
    AMOUNT.test(amount) &&
    typeof since === "number" &&
    Number.isSafeInteger(since) &&
    since > 0;
  if (!ok) throw new RpcFailure(ErrorCode.InvalidParams);
  const lookup = { coin, clientId, address, amount, since };
  return id === undefined ? lookup : { ...lookup, id: id as string };
}

function parseLookupParams(raw: unknown): Params & { lookup: WithdrawalLookup } {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { lookup, ...rest } = raw as Record<string, unknown>;
  if (!Object.keys(raw).every((key) => LOOKUP_KEYS.has(key))) {
    throw new RpcFailure(ErrorCode.InvalidParams);
  }
  return { ...parseParams(rest), lookup: parseLookup(lookup) };
}

export function batchHandlers(sign: CoreSign): Record<string, Handler> {
  return {
    "exchange.withdrawTerms": async (raw) => {
      const params = parseDeposit(raw);
      try {
        const exchange = signedExchange(params, sign);
        const calls = {
          call: caller(exchange),
          open: caller(createExchange(params.exchange, params.baseUrl)),
        };
        const terms = await readWithdrawTerms(
          params.exchange,
          exchange,
          calls,
          params.coin,
          params.network,
        );
        return { terms };
      } catch (error) {
        throw classify(error);
      }
    },
    "exchange.withdrawal": async (raw) => {
      const params = parseLookupParams(raw);
      try {
        const call = caller(signedExchange(params, sign));
        return await findWithdrawal(params.exchange, call, params.lookup);
      } catch (error) {
        throw classify(error);
      }
    },
  };
}
