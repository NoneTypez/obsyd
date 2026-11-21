// `sol.genesis`, `sol.balances`, `sol.tokenAccounts` and `sol.history` of the sidecar (N04, ADR 0055) against a
// local JSON-RPC node that answers batches with the recorded results of `test/fixtures/sol-data/answers.json`.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { failureCode, serve } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";
import { solDataHandlers } from "./sol-data.ts";

const ANSWERS_TEXT = readFileSync(
  new URL("../test/fixtures/sol-data/answers.json", import.meta.url),
  "utf8",
);
const ANSWERS = JSON.parse(ANSWERS_TEXT) as Record<string, unknown> & {
  wallet: string;
  other: string;
  walletUsdc: string;
  usdc: string;
  usdt: string;
  genesis: string;
};
const { wallet: WALLET, other: OTHER, walletUsdc: WALLET_USDC, usdc: USDC, usdt: USDT } = ANSWERS;
type Pages = Record<string, Record<string, unknown>>;

/** The recorded `result` of one question, cut from the file's text so big numbers stay exact. */
function result(method: string, args: unknown[]): unknown {
  const first = args[0] as string;
  if (method === "getGenesisHash") return ANSWERS.genesis;
  if (method === "getMultipleAccounts") return "@getMultipleAccounts";
  if (method === "getTokenAccountsByOwner") return `@getTokenAccountsByOwner.${first}`;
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

type Request = { id: number; method: string; params: unknown[] };

/** A node that answers every batch from the file and keeps each question it got. */
async function node(seen: Request[], status = () => 200) {
  return serve((_request, body) => {
    const batch = JSON.parse(body) as Request[];
    seen.push(...batch);
    const replies = batch.map((call) => {
      const answer = result(call.method, call.params);
      const text =
        typeof answer === "string" && answer.startsWith("@")
          ? raw(answer.slice(1))
          : JSON.stringify(answer);
      return `{"jsonrpc":"2.0","id":${call.id},"result":${text}}`;
    });
    return [status(), `[${replies.join(",")}]`];
  });
}

const handlers = solDataHandlers();
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

describe("sol.genesis", () => {
  it("gives the genesis hash of the node's network", async () => {
    const rpcUrl = await node([]);
    expect(await call("sol.genesis", { rpcUrl })).toEqual({ hash: ANSWERS.genesis });
  });

  it("is a network failure when the node fails", async () => {
    const rpcUrl = await node([], () => 503);
    expect(await failureCode(() => call("sol.genesis", { rpcUrl }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
  });
});

describe("sol.balances", () => {
  it("gives lamports and the units of each mint per wallet, a missing account as zero", async () => {
    const seen: Request[] = [];
    const rpcUrl = await node(seen);
    const answer = await call("sol.balances", {
      rpcUrl,
      addresses: [WALLET, OTHER],
      mints: [USDC, USDT],
    });
    expect(answer).toEqual({
      native: ["1234567890", "0"],
      tokens: [
        ["65000000", "0"],
        ["0", "0"],
      ],
    });
    expect(seen.map((r) => r.method)).toEqual([
      "getMultipleAccounts",
      "getTokenAccountsByOwner",
      "getTokenAccountsByOwner",
    ]);
  });

  it("takes only base58 addresses and mints, at most 25 wallets", async () => {
    const rpcUrl = await node([]);
    for (const addresses of [[], ["0xnot-solana"], Array(26).fill(WALLET)]) {
      expect(await failureCode(() => call("sol.balances", { rpcUrl, addresses, mints: [] }))).toBe(
        ErrorCode.InvalidParams,
      );
    }
    expect(
      await failureCode(() =>
        call("sol.balances", { rpcUrl, addresses: [WALLET], mints: ["../x"] }),
      ),
    ).toBe(ErrorCode.InvalidParams);
  });
});

describe("sol.tokenAccounts", () => {
  it("names the wallet's token accounts of the listed mints", async () => {
    const rpcUrl = await node([]);
    expect(await call("sol.tokenAccounts", { rpcUrl, owner: WALLET, mints: [USDC, USDT] })).toEqual(
      {
        accounts: [WALLET_USDC],
      },
    );
  });
});

type Item = Record<string, unknown>;
type Page = { items: Item[]; next: string | null };

describe("sol.history", () => {
  it("sums each transaction for the wallet and pages after a full page", async () => {
    const seen: Request[] = [];
    const rpcUrl = await node(seen);
    const page = (await call("sol.history", {
      rpcUrl,
      address: WALLET,
      owner: WALLET,
      before: null,
    })) as Page;
    expect(page.items).toHaveLength(24);
    const [first, second, failed, usdcOut, , spam] = page.items;
    expect(first).toMatchObject({
      time: 1794999940,
      failed: false,
      fee: null,
      sol: "1500000000",
      tokens: [],
    });
    expect(second).toMatchObject({ fee: "5000", sol: "-200005000", tokens: [] });
    expect(failed).toMatchObject({ failed: true, fee: "5000", sol: "-5000" });
    expect(usdcOut).toMatchObject({
      fee: "5000",
      sol: "-5000",
      tokens: [{ mint: USDC, decimals: 6, change: "-10000000" }],
    });
    expect(spam?.tokens).toEqual([{ mint: expect.any(String), decimals: 0, change: "1000" }]);
    expect(page.next).toBe((page.items.at(-1) as Item).signature);
    const getTransaction = seen.filter((r) => r.method === "getTransaction");
    expect(getTransaction[0]?.params[1]).toEqual({
      encoding: "jsonParsed",
      maxSupportedTransactionVersion: 1,
    });
  });

  it("reads a token account's feed for its owner and ends on a short page", async () => {
    const rpcUrl = await node([]);
    const page = (await call("sol.history", {
      rpcUrl,
      address: WALLET_USDC,
      owner: WALLET,
      before: null,
    })) as Page;
    expect(page.next).toBeNull();
    expect(page.items.map((item) => item.tokens)).toEqual([
      [{ mint: USDC, decimals: 6, change: "25000000" }],
      [{ mint: USDC, decimals: 6, change: "-10000000" }],
    ]);
    expect(page.items[0]).toMatchObject({ fee: null, sol: "0" });
  });

  it("refuses a cursor that is not a signature", async () => {
    const rpcUrl = await node([]);
    expect(
      await failureCode(() =>
        call("sol.history", { rpcUrl, address: WALLET, owner: WALLET, before: "/../x" }),
      ),
    ).toBe(ErrorCode.InvalidParams);
  });
});
