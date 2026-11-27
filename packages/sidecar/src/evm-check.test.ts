// `evm.check` and `evm.receipt` of the sidecar (B01, ADR 0067) against a local JSON-RPC node: the dry run of a batch
// asks whether a transfer would go through without signing anything, and the queue asks what became of a sent one.
import { hexToBigInt } from "viem";
import { describe, expect, it } from "vitest";
import { evmCheckHandlers } from "./evm-check.ts";
import { failureCode, serve } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";

// Made-up addresses.
const FROM = "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8";
const RECIPIENT = "0x13978aee95f38490e9769C39B2773Ed763d9cd5F";
const TOKEN = "0x2222222222222222222222222222222222222222";
const GWEI = 1_000_000_000n;
const HASH = `0x${"ab".repeat(32)}`;

interface Options {
  chainId?: number;
  /** The node answers `eth_estimateGas` with this JSON-RPC error. */
  refuse?: string;
  /** What `eth_getTransactionReceipt` returns. */
  receipt?: unknown;
  /** What `eth_getTransactionCount` returns (hex). */
  nonce?: string;
}

function node(methods: string[], options: Options = {}) {
  return serve((_request, body) => {
    const message = JSON.parse(body) as { id: number; method: string; params: unknown[] };
    methods.push(message.method);
    const reply = (fields: object) =>
      [200, JSON.stringify({ jsonrpc: "2.0", id: message.id, ...fields })] as [number, string];
    const ok = (result: unknown) => reply({ result });
    switch (message.method) {
      case "eth_chainId":
        return ok(`0x${(options.chainId ?? 1).toString(16)}`);
      case "eth_getBlockByNumber":
        return ok({
          number: "0x10",
          hash: HASH,
          parentHash: HASH,
          baseFeePerGas: `0x${(10n * GWEI).toString(16)}`,
          gasLimit: "0x1c9c380",
          gasUsed: "0x0",
          timestamp: "0x6553f100",
          transactions: [],
        });
      case "eth_maxPriorityFeePerGas":
        return ok(`0x${GWEI.toString(16)}`);
      case "eth_estimateGas":
        if (options.refuse) return reply({ error: { code: -32000, message: options.refuse } });
        return ok("0x5208");
      case "eth_getBalance":
        return ok(`0x${(5n * 10n ** 17n).toString(16)}`);
      case "eth_getTransactionReceipt":
        return ok(options.receipt ?? null);
      case "eth_getTransactionCount":
        return ok(options.nonce ?? "0x0");
      default:
        return reply({ error: { code: -32601, message: "no" } });
    }
  });
}

const transfer = (rpcUrl: string, extra: Record<string, unknown> = {}) => ({
  rpcUrl,
  chainId: 1,
  from: FROM,
  kind: "native",
  recipient: RECIPIENT,
  amount: "400000000000000000",
  ...extra,
});

const handlers = evmCheckHandlers();
const check = (params: unknown) => handlers["evm.check"]?.(params) as Promise<unknown>;
const receipt = (params: unknown) => handlers["evm.receipt"]?.(params) as Promise<unknown>;

describe("evm.check", () => {
  it("gives the gas, the fees and the native balance of the sender, and sends nothing", async () => {
    const methods: string[] = [];
    const answer = await check(transfer(await node(methods)));
    expect(answer).toEqual({
      gas: "21000",
      maxFeePerGas: (13n * GWEI).toString(),
      maxPriorityFeePerGas: GWEI.toString(),
      balance: (5n * 10n ** 17n).toString(),
    });
    expect(methods).not.toContain("eth_sendRawTransaction");
    expect(hexToBigInt("0x5208")).toBe(21000n);
  });

  it("tells a transfer the node refuses (a revert, too little to pay) from a silent node", async () => {
    for (const refuse of ["execution reverted", "insufficient funds for transfer"]) {
      const url = await node([], { refuse });
      expect(await check(transfer(url, { kind: "token", contract: TOKEN }))).toEqual({
        refused: true,
      });
    }
    const silent = await failureCode(() => check(transfer("http://127.0.0.1:9")));
    expect(silent).toBe(ErrorCode.NetworkUnavailable);
  });

  it("asks nothing more of a node of another chain", async () => {
    const methods: string[] = [];
    const code = await failureCode(async () =>
      check(transfer(await node(methods, { chainId: 56 }))),
    );
    expect(code).toBe(ErrorCode.NetworkUnavailable);
    expect(methods).toEqual(["eth_chainId"]);
  });

  it("refuses parameters that are not addresses, digits and a chain id", async () => {
    const url = "http://127.0.0.1:9";
    for (const bad of [{ from: "0x12" }, { amount: "1.5" }, { chainId: 0 }, { chainId: "1" }]) {
      const code = await failureCode(() => check(transfer(url, bad)));
      expect(code, JSON.stringify(bad)).toBe(ErrorCode.InvalidParams);
    }
  });
});

describe("evm.receipt", () => {
  // Above 2^53, so a float would round them (W07b, ADR 0079).
  const GAS_USED = 9_007_199_254_740_993n;
  const PRICE = 123_456_789_012_345_678_901n;
  const mined = (status: string, extra: object = {}) => ({
    transactionHash: HASH,
    status,
    blockNumber: "0x11",
    gasUsed: `0x${GAS_USED.toString(16)}`,
    effectiveGasPrice: `0x${PRICE.toString(16)}`,
    ...extra,
  });

  it("reads a transaction as pending, or confirmed or reverted with the gas it paid, exactly", async () => {
    const paid = { gasUsed: GAS_USED.toString(), effectiveGasPrice: PRICE.toString() };
    const cases: [unknown, object][] = [
      [null, { status: "pending" }],
      [mined("0x1"), { status: "confirmed", ...paid }],
      [mined("0x0"), { status: "reverted", ...paid }],
    ];
    for (const [answer, expected] of cases) {
      const url = await node([], { receipt: answer });
      expect(await receipt({ rpcUrl: url, hash: HASH })).toEqual(expected);
    }
  });

  it("gives the L1 data fee of an OP-stack receipt", async () => {
    const url = await node([], { receipt: mined("0x1", { l1Fee: "0x2386f26fc10000" }) });
    expect(await receipt({ rpcUrl: url, hash: HASH })).toMatchObject({
      l1Fee: "10000000000000000",
    });
  });

  it("gives the sender's mined nonce of a pending transaction when asked with the sender", async () => {
    const methods: string[] = [];
    const url = await node(methods, { nonce: "0x2a" });
    expect(await receipt({ rpcUrl: url, hash: HASH, from: FROM })).toEqual({
      status: "pending",
      nonce: "42",
    });
    expect(methods).toEqual(["eth_getTransactionReceipt", "eth_getTransactionCount"]);
  });

  it("reports a malformed receipt as a node failure", async () => {
    const bad = [
      mined("0x1", { gasUsed: "21000" }),
      mined("0x1", { effectiveGasPrice: undefined }),
      mined("0x1", { l1Fee: 5 }),
      mined("0x2"),
    ];
    for (const answer of bad) {
      const url = await node([], { receipt: answer });
      const code = await failureCode(() => receipt({ rpcUrl: url, hash: HASH }));
      expect(code, JSON.stringify(answer)).toBe(ErrorCode.NetworkUnavailable);
    }
  });

  it("reports a silent node and refuses a text that is not a hash or a sender", async () => {
    const silent = await failureCode(() => receipt({ rpcUrl: "http://127.0.0.1:9", hash: HASH }));
    expect(silent).toBe(ErrorCode.NetworkUnavailable);
    const bad = await failureCode(() => receipt({ rpcUrl: "http://127.0.0.1:9", hash: "0x12" }));
    expect(bad).toBe(ErrorCode.InvalidParams);
    const from = { rpcUrl: "http://127.0.0.1:9", hash: HASH, from: "0x12" };
    expect(await failureCode(() => receipt(from))).toBe(ErrorCode.InvalidParams);
  });
});
