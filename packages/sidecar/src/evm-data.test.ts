// Balances and history of the sidecar (N02, ADR 0038) against local servers only: a JSON-RPC node that runs
// Multicall3 from a table, and an explorer that answers with the recorded Blockscout v2 pages.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  type Hex,
  multicall3Abi,
  parseAbi,
} from "viem";
import { afterEach, describe, expect, it } from "vitest";
import { evmDataHandlers, MULTICALL3 } from "./evm-data.ts";
import { ErrorCode, RpcFailure } from "./rpc.ts";

const WALLET = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const OTHER = "0x13978aee95f38490e9769C39B2773Ed763d9cd5F";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const DAI = "0x6B175474E89094C44Da98b954EedeAC495271d0F";
const FIXTURES = new URL("../test/fixtures/evm-data/", import.meta.url);
const fixture = (name: string) => readFileSync(new URL(name, FIXTURES), "utf8");

const handlers = evmDataHandlers();
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

async function failureCode(run: () => Promise<unknown>): Promise<number | undefined> {
  try {
    await run();
  } catch (error) {
    return error instanceof RpcFailure ? error.code : undefined;
  }
  return undefined;
}

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

async function serve(
  answer: (request: IncomingMessage, body: string) => [number, string, Record<string, string>?],
) {
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const [status, text, headers] = answer(request, body);
      response.writeHead(status, { "content-type": "application/json", ...headers });
      response.end(text);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const balanceOf = parseAbi(["function getEthBalance(address) view returns (uint256)"]);

/** A node with Multicall3: native amounts and token amounts by address; a missing token amount fails that call. */
function multicallNode(
  native: Record<string, bigint>,
  tokens: Record<string, Record<string, bigint>>,
  seen: string[] = [],
) {
  return serve((_request, body) => {
    seen.push(body);
    const message = JSON.parse(body) as {
      id: number;
      method: string;
      params: [{ to: string; data: Hex }];
    };
    if (
      message.method !== "eth_call" ||
      message.params[0].to.toLowerCase() !== MULTICALL3.toLowerCase()
    ) {
      return [
        200,
        JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "no" } }),
      ];
    }
    const { args } = decodeFunctionData({ abi: multicall3Abi, data: message.params[0].data });
    const calls = args[0] as ReadonlyArray<{ target: string; callData: Hex }>;
    const results = calls.map(({ target, callData }) => {
      if (target.toLowerCase() === MULTICALL3.toLowerCase()) {
        const owner = decodeFunctionData({ abi: balanceOf, data: callData }).args[0];
        const amount = native[owner] ?? 0n;
        return {
          success: true,
          returnData: encodeFunctionResult({
            abi: balanceOf,
            functionName: "getEthBalance",
            result: amount,
          }),
        };
      }
      const owner = decodeFunctionData({ abi: erc20Abi, data: callData }).args[0] as string;
      const amount = tokens[target]?.[owner];
      if (amount === undefined) return { success: false, returnData: "0x" as Hex };
      return {
        success: true,
        returnData: encodeFunctionResult({
          abi: erc20Abi,
          functionName: "balanceOf",
          result: amount,
        }),
      };
    });
    const result = encodeFunctionResult({
      abi: multicall3Abi,
      functionName: "aggregate3",
      result: results,
    });
    return [200, JSON.stringify({ jsonrpc: "2.0", id: message.id, result })];
  });
}

describe("evm.balances", () => {
  it("reads the native coin and every token of every wallet in one multicall", async () => {
    const seen: string[] = [];
    const rpcUrl = await multicallNode(
      { [WALLET]: 5n, [OTHER]: 0n },
      { [USDC]: { [WALLET]: 2_500_000n, [OTHER]: 0n } },
      seen,
    );
    const reply = await call("evm.balances", {
      rpcUrl,
      addresses: [WALLET, OTHER],
      tokens: [USDC, DAI],
    });
    expect(reply).toEqual({
      native: ["5", "0"],
      tokens: [
        ["2500000", null],
        ["0", null],
      ],
    });
    expect(seen).toHaveLength(1);
  });

  it("falls back to the native coin alone on a network without Multicall3", async () => {
    const rpcUrl = await serve((_request, body) => {
      const one = (message: { id: number; method: string }) => {
        const result = message.method === "eth_getBalance" ? "0x2a" : "0x";
        return { jsonrpc: "2.0", id: message.id, result };
      };
      const parsed = JSON.parse(body) as
        | { id: number; method: string }
        | Array<{ id: number; method: string }>;
      return [200, JSON.stringify(Array.isArray(parsed) ? parsed.map(one) : one(parsed))];
    });
    const reply = await call("evm.balances", { rpcUrl, addresses: [WALLET], tokens: [USDC] });
    expect(reply).toEqual({ native: ["42"], tokens: [[null]] });
  });

  it("answers -32018 when the node is down", async () => {
    const rpcUrl = await serve(() => [503, "down"]);
    const code = await failureCode(() =>
      call("evm.balances", { rpcUrl, addresses: [WALLET], tokens: [] }),
    );
    expect(code).toBe(ErrorCode.NetworkUnavailable);
  });

  it("takes only RPC addresses, valid wallet and token addresses and at most 200 wallets", async () => {
    const many = Array.from({ length: 201 }, () => WALLET);
    const bad = [
      { rpcUrl: "file:///etc", addresses: [WALLET], tokens: [] },
      { rpcUrl: "http://127.0.0.1:1", addresses: ["0x1"], tokens: [] },
      { rpcUrl: "http://127.0.0.1:1", addresses: [WALLET], tokens: ["nope"] },
      { rpcUrl: "http://127.0.0.1:1", addresses: [], tokens: [] },
      { rpcUrl: "http://127.0.0.1:1", addresses: many, tokens: [] },
      { rpcUrl: "http://127.0.0.1:1", addresses: WALLET, tokens: [] },
    ];
    for (const params of bad) {
      expect(await failureCode(() => call("evm.balances", params))).toBe(ErrorCode.InvalidParams);
    }
  });

  it("sends exactly the recorded request the core's test node answers", async () => {
    const recorded = JSON.parse(fixture("multicall.json")) as {
      addresses: string[];
      tokens: string[];
      request: { to: string; data: string };
      result: string;
      expected: unknown;
    };
    const rpcUrl = await serve((_request, body) => {
      const message = JSON.parse(body) as { id: number; params: [{ to: string; data: string }] };
      const same = message.params[0].data === recorded.request.data;
      const answer = same
        ? { result: recorded.result }
        : { error: { code: -32000, message: "unexpected" } };
      return [200, JSON.stringify({ jsonrpc: "2.0", id: message.id, ...answer })];
    });
    const reply = await call("evm.balances", {
      rpcUrl,
      addresses: recorded.addresses,
      tokens: recorded.tokens,
    });
    expect(reply).toEqual(recorded.expected);
  });
});

/** The recorded explorer: pages by path and cursor; every request it got is kept. */
async function explorer(seen: string[], status = () => 200) {
  return serve((request) => {
    const url = request.url ?? "";
    seen.push(url);
    if (url.includes("/token-transfers"))
      return [status(), fixture("blockscout-token-transfers-1.json")];
    const page = url.includes("block_number=108") ? 2 : 1;
    return [status(), fixture(`blockscout-transactions-${page}.json`)];
  });
}

describe("evm.history", () => {
  it("gives a page of transactions with only the fields the core reads, and the cursor of the next", async () => {
    const seen: string[] = [];
    const apiUrl = await explorer(seen);
    const first = (await call("evm.history", {
      apiUrl,
      address: WALLET,
      kind: "transactions",
      cursor: null,
    })) as {
      items: Array<Record<string, unknown>>;
      next: Record<string, unknown> | null;
    };
    expect(seen[0]).toBe(`/api/v2/addresses/${WALLET}/transactions`);
    expect(first.items).toHaveLength(3);
    expect(first.items[0]).toEqual({
      hash: `0x${"1".repeat(64)}`,
      from: WALLET,
      to: "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
      value: "250000000000000000",
      fee: "21000000000000",
      status: "ok",
      timestamp: "2026-11-10T12:00:00.000000Z",
    });
    expect(first.next).toEqual({ block_number: 108, index: 3, items_count: 50 });
    const second = (await call("evm.history", {
      apiUrl,
      address: WALLET,
      kind: "transactions",
      cursor: first.next,
    })) as {
      items: Array<Record<string, unknown>>;
      next: unknown;
    };
    expect(seen[1]).toBe(
      `/api/v2/addresses/${WALLET}/transactions?block_number=108&index=3&items_count=50`,
    );
    expect(second.items[1]).toMatchObject({ status: null, timestamp: null, fee: null });
    expect(second.next).toBeNull();
  });

  it("gives ERC-20 transfers with the token contract and its decimals, never its name", async () => {
    const seen: string[] = [];
    const apiUrl = await explorer(seen);
    const page = (await call("evm.history", {
      apiUrl,
      address: WALLET,
      kind: "tokenTransfers",
      cursor: null,
    })) as {
      items: Array<Record<string, unknown>>;
    };
    expect(seen[0]).toBe(`/api/v2/addresses/${WALLET}/token-transfers?type=ERC-20`);
    expect(page.items[2]).toEqual({
      hash: `0x${"7".repeat(64)}`,
      from: "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
      to: WALLET,
      value: "1000",
      decimals: "18",
      token: "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
      timestamp: "2026-11-10T13:00:00.000000Z",
    });
    expect(JSON.stringify(page)).not.toContain("scam.example");
  });

  it("waits out one rate limit and asks again, and gives up on the second", async () => {
    const seen: string[] = [];
    let answers = 0;
    const apiUrl = await serve((request) => {
      seen.push(request.url ?? "");
      answers += 1;
      if (answers === 1) return [429, "", { "x-ratelimit-reset": "50" }];
      return [200, fixture("blockscout-transactions-2.json")];
    });
    const page = (await call("evm.history", {
      apiUrl,
      address: WALLET,
      kind: "transactions",
      cursor: null,
    })) as {
      items: unknown[];
    };
    expect(page.items).toHaveLength(2);
    expect(seen).toHaveLength(2);
    const limited = await serve(() => [429, "", { "x-ratelimit-reset": "10" }]);
    const code = await failureCode(() =>
      call("evm.history", { apiUrl: limited, address: WALLET, kind: "transactions", cursor: null }),
    );
    expect(code).toBe(ErrorCode.NetworkUnavailable);
  });

  it("keeps a pause between two requests to one explorer", async () => {
    const times: number[] = [];
    const apiUrl = await serve(() => {
      times.push(Date.now());
      return [200, fixture("blockscout-transactions-2.json")];
    });
    const params = { apiUrl, address: WALLET, kind: "transactions", cursor: null };
    await call("evm.history", params);
    await call("evm.history", params);
    expect((times[1] ?? 0) - (times[0] ?? 0)).toBeGreaterThanOrEqual(340);
  });

  it("answers -32018 on an error status or a malformed page", async () => {
    for (const [status, body] of [
      [500, "{}"],
      [200, "not json"],
      [200, JSON.stringify({ items: [{ hash: 7 }], next_page_params: null })],
      [200, JSON.stringify({ next_page_params: null })],
    ] as const) {
      const apiUrl = await serve(() => [status, body]);
      const code = await failureCode(() =>
        call("evm.history", { apiUrl, address: WALLET, kind: "transactions", cursor: null }),
      );
      expect(code, body).toBe(ErrorCode.NetworkUnavailable);
    }
  });

  it("takes only an explorer address, a wallet address, a known kind and a flat cursor", async () => {
    const base = {
      apiUrl: "http://127.0.0.1:1",
      address: WALLET,
      kind: "transactions",
      cursor: null,
    };
    const bad = [
      { ...base, apiUrl: "ftp://x" },
      { ...base, address: "0x1" },
      { ...base, kind: "internal" },
      { ...base, cursor: { nested: { a: 1 } } },
      { ...base, cursor: [1] },
    ];
    for (const params of bad) {
      expect(await failureCode(() => call("evm.history", params))).toBe(ErrorCode.InvalidParams);
    }
  });
});
