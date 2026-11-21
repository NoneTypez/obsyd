// `evm.quote` and `evm.send` of the sidecar (W07, ADR 0052) against a local JSON-RPC node and a stand-in core: the
// sidecar builds the EIP-1559 transaction, the core signs it (here viem with a fictional key), the node takes it.
import {
  encodeFunctionData,
  erc20Abi,
  type Hex,
  hexToBigInt,
  keccak256,
  parseTransaction,
  recoverTransactionAddress,
} from "viem";
// check:secrets-allow: the stand-in core signs with a fictional key (repeated bytes), in this test only
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import type { CoreRequest } from "./core.ts";
import { failureCode, serve } from "./evm-data.testing.ts";
import { evmSendHandlers } from "./evm-send.ts";
import { ErrorCode, RpcFailure } from "./rpc.ts";

// A fictional key (repeated bytes) and made-up addresses.
// check:secrets-allow: a fictional key of the stand-in core, in this test only
const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
const FROM = account.address;
const RECIPIENT = "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8";
const TOKEN = "0x2222222222222222222222222222222222222222";
const GWEI = 1_000_000_000n;

interface NodeLog {
  methods: string[];
  estimate?: Record<string, string>;
  sent?: Hex;
}

/** Chain 1 at a 10 gwei base fee and a 1 gwei tip; the next nonce of the wallet is 5. */
function node(log: NodeLog, options: { chainId?: number; refuseSend?: boolean } = {}) {
  return serve((_request, body) => {
    const message = JSON.parse(body) as { id: number; method: string; params: unknown[] };
    log.methods.push(message.method);
    const ok = (result: unknown) =>
      [200, JSON.stringify({ jsonrpc: "2.0", id: message.id, result })] as [number, string];
    switch (message.method) {
      case "eth_chainId":
        return ok(`0x${(options.chainId ?? 1).toString(16)}`);
      case "eth_getTransactionCount":
        return ok(message.params[1] === "pending" ? "0x5" : "0x3");
      case "eth_getBlockByNumber":
        return ok(block());
      case "eth_maxPriorityFeePerGas":
        return ok(`0x${GWEI.toString(16)}`);
      case "eth_estimateGas":
        log.estimate = message.params[0] as Record<string, string>;
        return ok(log.estimate.data && log.estimate.data !== "0x" ? "0xc350" : "0x5208");
      case "eth_sendRawTransaction":
        log.sent = message.params[0] as Hex;
        if (options.refuseSend) {
          return [
            200,
            JSON.stringify({
              jsonrpc: "2.0",
              id: message.id,
              error: { code: -32000, message: "insufficient funds" },
            }),
          ];
        }
        return ok(keccak256(log.sent));
      default:
        return [
          200,
          JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            error: { code: -32601, message: "no" },
          }),
        ];
    }
  });
}

function block() {
  return {
    number: "0x10",
    hash: `0x${"ab".repeat(32)}`,
    parentHash: `0x${"cd".repeat(32)}`,
    baseFeePerGas: `0x${(10n * GWEI).toString(16)}`,
    gasLimit: "0x1c9c380",
    gasUsed: "0x0",
    timestamp: "0x6553f100",
    transactions: [],
  };
}

interface SignCall {
  method: string;
  params: {
    runId: string;
    walletId: string;
    network: string;
    kind: string;
    tx: Record<string, string | number>;
    claim: Record<string, string>;
  };
}

/** The core: signs the transaction it is given with the fictional key, or answers what `answer` says. */
function core(calls: SignCall[], answer?: (raw: Hex) => unknown): CoreRequest {
  return async (method, params) => {
    const call = { method, params } as SignCall;
    calls.push(call);
    const tx = call.params.tx;
    const raw = await account.signTransaction({
      type: "eip1559",
      chainId: Number(tx.chainId),
      nonce: Number(tx.nonce),
      maxPriorityFeePerGas: BigInt(tx.maxPriorityFeePerGas as string),
      maxFeePerGas: BigInt(tx.maxFeePerGas as string),
      gas: BigInt(tx.gas as string),
      to: tx.to as Hex,
      value: BigInt(tx.value as string),
      data: tx.data as Hex,
    });
    return answer ? answer(raw) : { raw, hash: keccak256(raw) };
  };
}

const native = (rpcUrl: string) => ({
  rpcUrl,
  from: FROM,
  kind: "native",
  recipient: RECIPIENT,
  amount: "400000000000000000",
});

const sendParams = (rpcUrl: string, extra: Record<string, unknown> = {}) => ({
  ...native(rpcUrl),
  runId: "run-1",
  walletId: "wallet-1",
  network: "evm:1",
  ...extra,
});

const token = { kind: "token", amount: "25000000", contract: TOKEN };

describe("evm.quote", () => {
  it("gives the gas and the EIP-1559 fees the node estimates", async () => {
    const log: NodeLog = { methods: [] };
    const handlers = evmSendHandlers(core([]));
    const quote = await handlers["evm.quote"]?.(native(await node(log)));
    expect(quote).toEqual({
      gas: "21000",
      maxFeePerGas: (13n * GWEI).toString(),
      maxPriorityFeePerGas: GWEI.toString(),
    });
    expect(log.estimate?.from?.toLowerCase()).toBe(FROM.toLowerCase());
    expect(log.estimate?.to?.toLowerCase()).toBe(RECIPIENT.toLowerCase());
    expect(hexToBigInt(log.estimate?.value as Hex)).toBe(400000000000000000n);
  });

  it("estimates a token transfer as a call of the contract", async () => {
    const log: NodeLog = { methods: [] };
    const handlers = evmSendHandlers(core([]));
    const quote = await handlers["evm.quote"]?.({ ...native(await node(log)), ...token });
    expect(quote).toMatchObject({ gas: "50000" });
    expect(log.estimate?.to?.toLowerCase()).toBe(TOKEN.toLowerCase());
    expect(log.estimate?.data).toBe(
      encodeFunctionData({
        abi: erc20Abi,
        functionName: "transfer",
        args: [RECIPIENT, 25000000n],
      }),
    );
  });

  it("refuses parameters that are not addresses and digits", async () => {
    const handlers = evmSendHandlers(core([]));
    const url = "http://127.0.0.1:9";
    for (const bad of [
      { recipient: "0x12ab…zz" },
      { amount: "0.40" },
      { amount: "-1" },
      { kind: "approve" },
      { kind: "token" },
      { rpcUrl: "file:///etc" },
    ]) {
      const code = await failureCode(
        () => handlers["evm.quote"]?.({ ...native(url), ...bad }) as Promise<unknown>,
      );
      expect(code, JSON.stringify(bad)).toBe(ErrorCode.InvalidParams);
    }
  });
});

describe("evm.send", () => {
  it("builds the transfer, has the core sign it and sends exactly the signed bytes", async () => {
    const log: NodeLog = { methods: [] };
    const calls: SignCall[] = [];
    const handlers = evmSendHandlers(core(calls));
    const reply = (await handlers["evm.send"]?.(sendParams(await node(log)))) as { hash: Hex };
    expect(calls).toHaveLength(1);
    const call = calls[0] as SignCall;
    expect(call.method).toBe("sign_request");
    expect(call.params).toEqual({
      runId: "run-1",
      walletId: "wallet-1",
      network: "evm:1",
      kind: "native",
      tx: {
        chainId: 1,
        nonce: 5,
        maxPriorityFeePerGas: GWEI.toString(),
        maxFeePerGas: (13n * GWEI).toString(),
        gas: "21000",
        to: RECIPIENT,
        value: "400000000000000000",
        data: "0x",
      },
      claim: { recipient: RECIPIENT, amount: "400000000000000000" },
    });
    expect(log.sent).toBeDefined();
    expect(reply.hash).toBe(keccak256(log.sent as Hex));
    const sent = parseTransaction(log.sent as Hex);
    expect(sent.value).toBe(400000000000000000n);
    expect(await recoverTransactionAddress({ serializedTransaction: log.sent as never })).toBe(
      FROM,
    );
  });

  it("sends a token as transfer data to its contract with the contract in the claim", async () => {
    const log: NodeLog = { methods: [] };
    const calls: SignCall[] = [];
    const handlers = evmSendHandlers(core(calls));
    await handlers["evm.send"]?.(sendParams(await node(log), token));
    const params = (calls[0] as SignCall).params;
    expect(params.kind).toBe("token");
    expect(params.tx).toMatchObject({ to: TOKEN, value: "0", gas: "50000" });
    expect(params.claim).toEqual({ recipient: RECIPIENT, amount: "25000000", contract: TOKEN });
    expect(parseTransaction(log.sent as Hex).to?.toLowerCase()).toBe(TOKEN.toLowerCase());
  });

  it("passes a refusal of the core on and sends nothing", async () => {
    const log: NodeLog = { methods: [] };
    const refuse: CoreRequest = async () => {
      throw new RpcFailure(ErrorCode.ClaimMismatch);
    };
    const handlers = evmSendHandlers(refuse);
    const code = await failureCode(
      async () => handlers["evm.send"]?.(sendParams(await node(log))) as Promise<unknown>,
    );
    expect(code).toBe(ErrorCode.ClaimMismatch);
    expect(log.methods).not.toContain("eth_sendRawTransaction");
  });

  it("sends nothing when the core's hash is not the hash of its bytes", async () => {
    const log: NodeLog = { methods: [] };
    const handlers = evmSendHandlers(core([], (raw) => ({ raw, hash: `0x${"00".repeat(32)}` })));
    const code = await failureCode(
      async () => handlers["evm.send"]?.(sendParams(await node(log))) as Promise<unknown>,
    );
    expect(code).toBe(ErrorCode.SigningFailed);
    expect(log.methods).not.toContain("eth_sendRawTransaction");
  });

  it("asks no signature from a node of another chain", async () => {
    const log: NodeLog = { methods: [] };
    const calls: SignCall[] = [];
    const handlers = evmSendHandlers(core(calls));
    const code = await failureCode(
      async () =>
        handlers["evm.send"]?.(sendParams(await node(log, { chainId: 56 }))) as Promise<unknown>,
    );
    expect(code).toBe(ErrorCode.NetworkUnavailable);
    expect(calls).toHaveLength(0);
  });

  it("reports a node that refuses the signed transaction as a network failure", async () => {
    const log: NodeLog = { methods: [] };
    const handlers = evmSendHandlers(core([]));
    const code = await failureCode(
      async () =>
        handlers["evm.send"]?.(
          sendParams(await node(log, { refuseSend: true })),
        ) as Promise<unknown>,
    );
    expect(code).toBe(ErrorCode.NetworkUnavailable);
  });
});
