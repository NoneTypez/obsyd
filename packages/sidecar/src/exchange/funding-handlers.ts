// The funding methods of protocol v1 (E10, ADR 0068): `exchange.fundingBalance` reads the funding account of OKX or
// KuCoin (a read the core signs outside a run); `exchange.transfer` moves a coin from the trading account to the
// funding account of the same account inside the run of the withdrawal it tops up (the core signs it only there).
import { ErrorCode, type Handler, RpcFailure } from "../rpc.ts";
import type { CoreSign } from "./delegate.ts";
import { classify } from "./errors.ts";
import {
  hasFunding,
  parseTransfer,
  readFunding,
  submitTransfer,
  type TransferInput,
} from "./funding.ts";
import { KEYS, type Params, parseParams, signedExchange } from "./handlers.ts";
import { caller } from "./read.ts";

const TRANSFER_KEYS = new Set([...KEYS, "run", "transfer"]);

/** `exchange.transfer`: an account, the run that permits the transfer, and the transfer. */
function parseTransferParams(raw: unknown): Params & { run: string; transfer: TransferInput } {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { run, transfer, ...rest } = raw as Record<string, unknown>;
  const known = Object.keys(raw).every((key) => TRANSFER_KEYS.has(key));
  if (!known || typeof run !== "string" || run === "")
    throw new RpcFailure(ErrorCode.InvalidParams);
  return { ...parseParams(rest), run, transfer: parseTransfer(transfer) };
}

function withFunding<T extends Params>(params: T): T {
  if (!hasFunding(params.exchange)) throw new RpcFailure(ErrorCode.OperationNotAllowed);
  return params;
}

export function fundingHandlers(sign: CoreSign): Record<string, Handler> {
  return {
    "exchange.fundingBalance": async (raw) => {
      const params = withFunding(parseParams(raw));
      try {
        return { balances: await readFunding(params.exchange, signedExchange(params, sign)) };
      } catch (error) {
        throw classify(error);
      }
    },
    "exchange.transfer": async (raw) => {
      const params = withFunding(parseTransferParams(raw));
      try {
        const exchange = signedExchange(params, sign, params.run);
        return await submitTransfer(params.exchange, caller(exchange), params.transfer);
      } catch (error) {
        throw classify(error);
      }
    },
  };
}
