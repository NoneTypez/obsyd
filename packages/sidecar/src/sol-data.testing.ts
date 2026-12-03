// Shared by the Solana sidecar tests (N04, ADR 0055; N09, ADR 0098): a local JSON-RPC node that answers batches with
// the recorded results of `test/fixtures/sol-data/answers.json`, and the handlers.
import { readFileSync } from "node:fs";
import { serve } from "./evm-data.testing.ts";
import type { Handler } from "./rpc.ts";
import { solDataHandlers, TOKEN_2022_PROGRAM } from "./sol-data.ts";
import { solFoundHandlers } from "./sol-found.ts";

const ANSWERS_TEXT = readFileSync(
  new URL("../test/fixtures/sol-data/answers.json", import.meta.url),
  "utf8",
);
export const ANSWERS = JSON.parse(ANSWERS_TEXT) as Record<string, unknown> & {
  wallet: string;
  other: string;
  walletUsdc: string;
  usdc: string;
  usdt: string;
  genesis: string;
  found: string;
  found2022: string;
};
export const {
  wallet: WALLET,
  other: OTHER,
  walletUsdc: WALLET_USDC,
  usdc: USDC,
  usdt: USDT,
} = ANSWERS;
type Pages = Record<string, Record<string, unknown>>;

/** The recorded `result` of one question, cut from the file's text so big numbers stay exact. */
function result(method: string, args: unknown[]): unknown {
  const first = args[0] as string;
  if (method === "getGenesisHash") return ANSWERS.genesis;
  if (method === "getMultipleAccounts") return { multiple: args[0] as string[] };
  if (method === "getTokenAccountsByOwner") {
    const program = (args[1] as { programId: string }).programId;
    const feed =
      program === TOKEN_2022_PROGRAM ? "getTokenAccountsByOwner2022" : "getTokenAccountsByOwner";
    return `@${feed}.${first}`;
  }
  if (method === "getSignaturesForAddress") {
    const before = (args[1] as { before?: string }).before ?? "first";
    return (ANSWERS.getSignaturesForAddress as Pages)[first]?.[before] ?? [];
  }
  if (method === "getTransaction") return `@getTransaction.${first}`;
  throw new Error(`unexpected ${method}`);
}

/** The raw JSON text at a dotted path of the file (numbers as written). */
function raw(path: string): string {
  const value = path
    .split(".")
    .reduce<unknown>(
      (node, key) => (node as Record<string, unknown>)[key],
      JSON.parse(ANSWERS_TEXT.replaceAll(/:\s*(\d{16,})/g, ': "$1"')),
    );
  return JSON.stringify(value).replaceAll(/"(\d{16,})"/g, "$1");
}

/** `getMultipleAccounts`: the recorded account of each asked address, in the order asked. */
function accounts(addresses: string[]): string {
  const value = addresses.map((address) => raw(`getMultipleAccounts.value.${address}`));
  return `{"context":${raw("getMultipleAccounts.context")},"value":[${value.join(",")}]}`;
}

export type Request = { id: number; method: string; params: unknown[] };

/** A node that answers every batch from the file and keeps each question it got. */
export async function node(seen: Request[], status = () => 200) {
  return serve((_request, body) => {
    const batch = JSON.parse(body) as Request[];
    seen.push(...batch);
    const replies = batch.map((call) => {
      const answer = result(call.method, call.params);
      const text =
        typeof answer === "string" && answer.startsWith("@")
          ? raw(answer.slice(1))
          : typeof answer === "object" && answer !== null && "multiple" in answer
            ? accounts(answer.multiple as string[])
            : JSON.stringify(answer);
      return `{"jsonrpc":"2.0","id":${call.id},"result":${text}}`;
    });
    return [status(), `[${replies.join(",")}]`];
  });
}

export const handlers: Record<string, Handler> = {
  ...solDataHandlers({ rateWaitMs: 5 }),
  ...solFoundHandlers({ rateWaitMs: 5 }),
};
export const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};
