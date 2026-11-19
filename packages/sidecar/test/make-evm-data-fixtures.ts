// The recorded Multicall3 answer for N02 (ADR 0038): what `evm.balances` sends for two wallets and the token list
// of Ethereum in the core, and the answer a node gives for a fixed state. The core's integration test serves the
// same file from its local node. Run: `node packages/sidecar/test/make-evm-data-fixtures.ts`. Wallets are public
// test vectors (ethereum/tests keyaddr), amounts are fictional.
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  type Hex,
  multicall3Abi,
  parseAbi,
} from "viem";
import { evmDataHandlers, MULTICALL3 } from "../src/evm-data.ts";

const WALLETS = [
  "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
  "0x13978aee95f38490e9769C39B2773Ed763d9cd5F",
];
const TOKEN_FILE = new URL(
  "../../../apps/desktop/src-tauri/src/commands/evm_data/tokens.json",
  import.meta.url,
);
const TOKENS = JSON.parse(readFileSync(TOKEN_FILE, "utf8"))["evm:1"] as Array<{
  symbol: string;
  address: string;
}>;
const NATIVE: Record<string, bigint> = { [WALLETS[0] as string]: 1_500_000_000_000_000_000n };
const HELD: Record<string, bigint> = {
  [`${WALLETS[0]}:USDC`]: 2_500_000n,
  [`${WALLETS[1]}:LINK`]: 7_000_000_000_000_000_000n,
};
/** One call that fails on its own (a token contract that reverts for this wallet). */
const FAILING = `${WALLETS[1]}:WBTC`;
const GET_ETH_BALANCE = parseAbi(["function getEthBalance(address) view returns (uint256)"]);

function answer(data: Hex): Hex {
  const { args } = decodeFunctionData({ abi: multicall3Abi, data });
  const calls = args[0] as ReadonlyArray<{ target: string; callData: Hex }>;
  const results = calls.map(({ target, callData }) => {
    if (target.toLowerCase() === MULTICALL3.toLowerCase()) {
      const owner = decodeFunctionData({ abi: GET_ETH_BALANCE, data: callData }).args[0];
      const result = NATIVE[owner] ?? 0n;
      return { success: true, returnData: encodeFunctionResult({ abi: GET_ETH_BALANCE, result }) };
    }
    const owner = decodeFunctionData({ abi: erc20Abi, data: callData }).args[0] as string;
    const symbol = TOKENS.find((t) => t.address.toLowerCase() === target.toLowerCase())?.symbol;
    if (`${owner}:${symbol}` === FAILING) return { success: false, returnData: "0x" as Hex };
    const result = HELD[`${owner}:${symbol}`] ?? 0n;
    return {
      success: true,
      returnData: encodeFunctionResult({ abi: erc20Abi, functionName: "balanceOf", result }),
    };
  });
  return encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result: results });
}

const recorded: { request?: { to: string; data: Hex }; result?: Hex } = {};
const node = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => {
    body += chunk;
  });
  request.on("end", () => {
    const message = JSON.parse(body) as { id: number; params: [{ to: string; data: Hex }] };
    const { to, data } = message.params[0];
    recorded.request = { to, data };
    recorded.result = answer(data);
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: recorded.result }));
  });
});
await new Promise<void>((resolve) => node.listen(0, "127.0.0.1", resolve));
const rpcUrl = `http://127.0.0.1:${(node.address() as AddressInfo).port}`;
const tokens = TOKENS.map((t) => t.address);
const expected = await evmDataHandlers()["evm.balances"]?.({ rpcUrl, addresses: WALLETS, tokens });
node.close();

const file = new URL("fixtures/evm-data/multicall.json", import.meta.url);
const about =
  "Recorded by make-evm-data-fixtures.ts: the eth_call evm.balances sends for two public test-vector wallets and the Ethereum token list of the core, the node's answer and what the sidecar returns. Amounts are fictional.";
writeFileSync(
  file,
  `${JSON.stringify({ about, addresses: WALLETS, tokens, request: recorded.request, result: recorded.result, expected }, null, 2)}\n`,
);
console.log(`wrote ${file.pathname}`);
