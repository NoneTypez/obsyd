// Shared by the Sui sidecar tests (N07, ADR 0058; N09, ADR 0098): a local Sui GraphQL service that answers with
// `test/fixtures/sui-data/answers.json` — the chain, every coin of each aliased wallet, coin metadata, history pages.
import { readFileSync } from "node:fs";
import { serve } from "./evm-data.testing.ts";
import type { Handler } from "./rpc.ts";
import { suiDataHandlers } from "./sui-data.ts";
import { suiFoundHandlers } from "./sui-found.ts";

export const ANSWERS = JSON.parse(
  readFileSync(new URL("../test/fixtures/sui-data/answers.json", import.meta.url), "utf8"),
) as {
  wallet: string;
  other: string;
  empty: string;
  usdc: string;
  found: string;
  chainIdentifier: string;
  balances: Record<string, string>;
  coinMetadata: Record<string, { symbol: string; decimals: number }>;
  pages: Record<string, unknown>;
};
export const { wallet: WALLET, other: OTHER, empty: EMPTY, usdc: USDC } = ANSWERS;

export interface Asked {
  query: string;
  variables: Record<string, unknown>;
  bytes: number;
}

/** Every coin of each wallet asked under an alias `w<n>` with the variable `a<n>`. */
function balancesOf(variables: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  for (const [name, wallet] of Object.entries(variables)) {
    const nodes = Object.entries(ANSWERS.balances)
      .filter(([key]) => key.startsWith(`${String(wallet)}|`))
      .map(([key, totalBalance]) => ({ coinType: { repr: key.split("|")[1] }, totalBalance }));
    data[`w${name.slice(1)}`] = { balances: { nodes } };
  }
  return { data };
}

function metadataOf(variables: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  for (const [name, type] of Object.entries(variables))
    data[`c${name.slice(1)}`] = ANSWERS.coinMetadata[String(type)] ?? null;
  return { data };
}

/** The recorded service by the field asked; every request it got is kept. */
export async function graphql(seen: Asked[], status = () => 200) {
  return serve((_request, body) => {
    const asked = JSON.parse(body) as Asked;
    seen.push({ ...asked, bytes: Buffer.byteLength(body) });
    const reply = (value: unknown): [number, string] =>
      value === undefined ? [404, "not found"] : [status(), JSON.stringify(value)];
    const v = asked.variables ?? {};
    if (asked.query.includes("chainIdentifier"))
      return reply({ data: { chainIdentifier: ANSWERS.chainIdentifier } });
    if (asked.query.includes("balances(")) return reply(balancesOf(v));
    if (asked.query.includes("coinMetadata")) return reply(metadataOf(v));
    if (asked.query.includes("transactions"))
      return reply(ANSWERS.pages[`${String(v.address)}|${String(v.cursor ?? "")}`]);
    return [404, "not found"];
  });
}

const handlers: Record<string, Handler> = { ...suiDataHandlers(), ...suiFoundHandlers() };
export const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};
