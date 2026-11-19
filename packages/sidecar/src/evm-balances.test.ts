// `evm.balances` of the sidecar (N02, ADR 0038) against a local JSON-RPC node that runs Multicall3 from a table,
// and against the recorded answer the core's integration test serves.
import {
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  type Hex,
  multicall3Abi,
  parseAbi,
} from "viem";
import { describe, expect, it } from "vitest";
import { call, DAI, failureCode, fixture, OTHER, serve, USDC, WALLET } from "./evm-data.testing.ts";
import { MULTICALL3 } from "./evm-data.ts";
import { ErrorCode } from "./rpc.ts";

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
