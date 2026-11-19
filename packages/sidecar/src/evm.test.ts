// The EVM methods of the sidecar (N01, ADR 0036) against the one vector file of the core and a local JSON-RPC
// stub: no public network. The test turns the vector keys into public keys with viem (an independent
// implementation); the methods themselves only ever receive public keys.
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { getAddress } from "viem";
// check:secrets-allow: public test vectors turned into public keys, in this test only
import { privateKeyToAccount } from "viem/accounts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { evmHandlers } from "./evm.ts";
import { ErrorCode, RpcFailure } from "./rpc.ts";

interface Vectors {
  keyaddr: Array<{ key: string; addr: string }>;
  erc55: string[];
}

const VECTORS: Vectors = JSON.parse(
  readFileSync(
    new URL("../../../apps/desktop/src-tauri/src/signer/evm/vectors.json", import.meta.url),
    "utf8",
  ),
);

const handlers = evmHandlers();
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

const CHAIN_ID = 31_337;
const BALANCE_WEI = 1_234_500_000_000_000_000n;
const ADDRESS = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";

function stubNode(answer: (method: string) => unknown): Server {
  return createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const message = JSON.parse(body) as { id: number; method: string };
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({ jsonrpc: "2.0", id: message.id, ...(answer(message.method) as object) }),
      );
    });
  });
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("evm.address", () => {
  it("gives the address of every ethereum/tests key from its public key alone", async () => {
    expect(VECTORS.keyaddr).toHaveLength(2);
    for (const { key, addr } of VECTORS.keyaddr) {
      // check:secrets-allow: public test vector of ethereum/tests, in this test only
      const { publicKey } = privateKeyToAccount(`0x${key}`);
      const { address } = (await call("evm.address", { publicKey })) as { address: string };
      expect(address.toLowerCase()).toBe(`0x${addr}`);
      expect(address).toBe(getAddress(address));
    }
  });

  it("writes every ERC-55 address the way the standard does, as the core does", () => {
    for (const written of VECTORS.erc55) {
      expect(getAddress(written.toLowerCase())).toBe(written);
    }
  });

  it("takes only an uncompressed public key", async () => {
    const bad = [
      null,
      {},
      { publicKey: "0x02" },
      { publicKey: `0x04${"a".repeat(127)}` },
      { publicKey: 7 },
    ];
    for (const params of bad) {
      expect(await failureCode(() => call("evm.address", params))).toBe(ErrorCode.InvalidParams);
    }
  });
});

describe("evm.chainId and evm.balance on a local node", () => {
  const node = stubNode((method) => {
    if (method === "eth_chainId") return { result: `0x${CHAIN_ID.toString(16)}` };
    if (method === "eth_getBalance") return { result: `0x${BALANCE_WEI.toString(16)}` };
    return { error: { code: -32601, message: "no such method" } };
  });
  let rpcUrl = "";
  beforeAll(async () => {
    rpcUrl = await listen(node);
  });
  afterAll(() => {
    node.close();
  });

  it("reads the chain id the node reports", async () => {
    expect(await call("evm.chainId", { rpcUrl })).toEqual({ chainId: CHAIN_ID });
  });

  it("reads the native balance in wei as a digit string", async () => {
    expect(await call("evm.balance", { rpcUrl, address: ADDRESS })).toEqual({
      amountRaw: BALANCE_WEI.toString(),
    });
  });

  it("refuses an address that is not an EVM address and a URL that is not http(s)", async () => {
    expect(await failureCode(() => call("evm.balance", { rpcUrl, address: "0x1234" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(() => call("evm.chainId", { rpcUrl: "file:///etc/hosts" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(() => call("evm.chainId", {}))).toBe(ErrorCode.InvalidParams);
  });
});

describe("a node that does not answer", () => {
  it("is reported as NetworkUnavailable", async () => {
    const closed = createServer();
    const rpcUrl = await listen(closed);
    closed.close();
    expect(await failureCode(() => call("evm.chainId", { rpcUrl }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
    expect(await failureCode(() => call("evm.balance", { rpcUrl, address: ADDRESS }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
  });

  it("is also what a node answering with an error gives", async () => {
    const refusing = stubNode(() => ({ error: { code: -32000, message: "fictional failure" } }));
    const rpcUrl = await listen(refusing);
    expect(await failureCode(() => call("evm.chainId", { rpcUrl }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
    refusing.close();
  });
});
