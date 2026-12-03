// `evm.tokenBalances` and `evm.tokenMeta` of the sidecar (N09, ADR 0098) against a local JSON-RPC node that runs
// Multicall3 from a table: amounts of exact (wallet, token) pairs, and what a token is (a string or a bytes32 symbol).
import {
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  type Hex,
  multicall3Abi,
  parseAbi,
  stringToHex,
} from "viem";
import { describe, expect, it } from "vitest";
import { call, DAI, failureCode, OTHER, serve, USDC, WALLET } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";

const BYTES32_SYMBOL = parseAbi(["function symbol() view returns (bytes32)"]);
const MKR = "0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2";

type Token = {
  balances?: Record<string, bigint>;
  symbol?: string;
  bytes32?: string;
  decimals?: number;
};

function answer(token: Token | undefined, callData: Hex) {
  const fail = { success: false, returnData: "0x" as Hex };
  if (!token) return fail;
  const { functionName, args } = decodeFunctionData({ abi: erc20Abi, data: callData });
  if (functionName === "balanceOf") {
    const amount = token.balances?.[args[0] as string];
    if (amount === undefined) return fail;
    return {
      success: true,
      returnData: encodeFunctionResult({ abi: erc20Abi, functionName, result: amount }),
    };
  }
  if (functionName === "decimals" && token.decimals !== undefined)
    return {
      success: true,
      returnData: encodeFunctionResult({ abi: erc20Abi, functionName, result: token.decimals }),
    };
  if (functionName === "symbol" && token.symbol !== undefined)
    return {
      success: true,
      returnData: encodeFunctionResult({ abi: erc20Abi, functionName, result: token.symbol }),
    };
  if (functionName === "symbol" && token.bytes32 !== undefined) {
    const result = stringToHex(token.bytes32, { size: 32 });
    return {
      success: true,
      returnData: encodeFunctionResult({ abi: BYTES32_SYMBOL, functionName, result }),
    };
  }
  return fail;
}

function tokenNode(tokens: Record<string, Token>, seen: string[] = []) {
  return serve((_request, body) => {
    seen.push(body);
    const message = JSON.parse(body) as { id: number; params: [{ to: string; data: Hex }] };
    const { args } = decodeFunctionData({ abi: multicall3Abi, data: message.params[0].data });
    const calls = args[0] as ReadonlyArray<{ target: string; callData: Hex }>;
    const results = calls.map(({ target, callData }) => answer(tokens[target], callData));
    const result = encodeFunctionResult({
      abi: multicall3Abi,
      functionName: "aggregate3",
      result: results,
    });
    return [200, JSON.stringify({ jsonrpc: "2.0", id: message.id, result })];
  });
}

describe("evm.tokenBalances", () => {
  it("reads the amount of each (wallet, token) pair, null where the token does not answer", async () => {
    const seen: string[] = [];
    const rpcUrl = await tokenNode(
      { [USDC]: { balances: { [WALLET]: 7n } }, [DAI]: { balances: { [OTHER]: 0n } } },
      seen,
    );
    const pairs = [
      { owner: WALLET, token: USDC },
      { owner: OTHER, token: DAI },
      { owner: WALLET, token: MKR },
    ];
    expect(await call("evm.tokenBalances", { rpcUrl, pairs })).toEqual({
      amounts: ["7", "0", null],
    });
    expect(seen).toHaveLength(1);
  });

  it("answers -32018 when the node is down and refuses bad pairs and more than 500", async () => {
    const down = await serve(() => [503, "down"]);
    const pairs = [{ owner: WALLET, token: USDC }];
    expect(await failureCode(() => call("evm.tokenBalances", { rpcUrl: down, pairs }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
    const many = Array.from({ length: 501 }, () => pairs[0]);
    for (const bad of [[], many, [{ owner: "0x1", token: USDC }], [{ owner: WALLET }]]) {
      const code = await failureCode(() => call("evm.tokenBalances", { rpcUrl: down, pairs: bad }));
      expect(code).toBe(ErrorCode.InvalidParams);
    }
  });
});

describe("evm.tokenMeta", () => {
  it("reads the symbol and decimals of each token: a string, a bytes32 symbol, or nothing", async () => {
    const rpcUrl = await tokenNode({
      [USDC]: { symbol: "USDC", decimals: 6 },
      [MKR]: { bytes32: "MKR", decimals: 18 },
      [DAI]: { decimals: 18 },
    });
    const reply = await call("evm.tokenMeta", { rpcUrl, tokens: [USDC, MKR, DAI, OTHER] });
    expect(reply).toEqual({
      tokens: [
        { symbol: "USDC", decimals: 6 },
        { symbol: "MKR", decimals: 18 },
        { symbol: null, decimals: 18 },
        { symbol: null, decimals: null },
      ],
    });
  });

  it("takes 1 to 100 valid token addresses", async () => {
    const rpcUrl = "http://127.0.0.1:1";
    for (const tokens of [[], Array.from({ length: 101 }, () => USDC), ["nope"]]) {
      expect(await failureCode(() => call("evm.tokenMeta", { rpcUrl, tokens }))).toBe(
        ErrorCode.InvalidParams,
      );
    }
  });
});
