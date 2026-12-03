// The recorded Multicall3 answers of a token found outside the list on Ethereum (N09, ADR 0098): what
// `evm.tokenBalances` and `evm.tokenMeta` send for the contract that came in to the first test-vector wallet in the
// recorded history (`tokentx-*.json`), and a node's answer for a fixed state. The core's `tests/tokens_flow.rs`
// serves them from its local node. Run: `node packages/sidecar/test/make-evm-found-fixtures.ts`, then format the file
// with Biome. The wallet is a public test vector (ethereum/tests keyaddr); the symbol and the amount are fictional.
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { decodeFunctionData, encodeFunctionResult, erc20Abi, type Hex, multicall3Abi } from "viem";
import { evmFoundHandlers } from "../src/evm-found.ts";

const WALLET = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const TOKEN = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";
const HELD = 1_000_000_000_000_000_000_000n;
const SYMBOL = "FICT";
const DECIMALS = 18;

function answer(data: Hex): Hex {
  const { args } = decodeFunctionData({ abi: multicall3Abi, data });
  const calls = args[0] as ReadonlyArray<{ target: string; callData: Hex }>;
  const results = calls.map(({ callData }) => {
    const { functionName } = decodeFunctionData({ abi: erc20Abi, data: callData });
    const result =
      functionName === "balanceOf" ? HELD : functionName === "symbol" ? SYMBOL : DECIMALS;
    const returnData = encodeFunctionResult({
      abi: erc20Abi,
      functionName: functionName as "balanceOf",
      result: result as bigint,
    });
    return { success: true, returnData };
  });
  return encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result: results });
}

type Call = { request: { to: string; data: Hex }; result: Hex };

async function record(method: string, params: Record<string, unknown>) {
  const calls: Call[] = [];
  const node = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const message = JSON.parse(body) as { id: number; params: [{ to: string; data: Hex }] };
      const { to, data } = message.params[0];
      const result = answer(data);
      calls.push({ request: { to, data }, result });
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    });
  });
  await new Promise<void>((resolve) => node.listen(0, "127.0.0.1", resolve));
  const rpcUrl = `http://127.0.0.1:${(node.address() as AddressInfo).port}`;
  const expected = await evmFoundHandlers()[method]?.({ rpcUrl, ...params });
  node.close();
  return { calls, expected };
}

const balances = await record("evm.tokenBalances", { pairs: [{ owner: WALLET, token: TOKEN }] });
const meta = await record("evm.tokenMeta", { tokens: [TOKEN] });
const file = new URL("fixtures/evm-data/found.json", import.meta.url);
const content = {
  about:
    "Recorded by make-evm-found-fixtures.ts: the eth_calls evm.tokenBalances and evm.tokenMeta send for a contract outside the token list that came in to a public test-vector wallet, the node's answers and what the sidecar returns. Symbol and amount are fictional.",
  wallet: WALLET,
  token: TOKEN,
  calls: [...balances.calls, ...meta.calls],
  expected: { tokenBalances: balances.expected, tokenMeta: meta.expected },
};
writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
console.log(`wrote ${file.pathname}`);
