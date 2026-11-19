// The recorded Multicall3 answers for N02 and N08 (ADR 0038, 0040): what `evm.balances` sends for two wallets and
// the token list of each default network in the core, and the answer a node gives for a fixed state. The core's
// integration tests serve the same files from their local nodes: `multicall.json` (Ethereum) and
// `multicall-networks.json` (the other default networks, by network key). Run:
// `node packages/sidecar/test/make-evm-data-fixtures.ts`. Wallets are public test vectors (ethereum/tests keyaddr),
// amounts are fictional.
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
const [FIRST, SECOND] = WALLETS as [string, string];
const TOKEN_FILE = new URL(
  "../../../apps/desktop/src-tauri/src/commands/evm_data/tokens.json",
  import.meta.url,
);
const LISTS = JSON.parse(readFileSync(TOKEN_FILE, "utf8")) as Record<
  string,
  Array<{ symbol: string; address: string }>
>;
const GET_ETH_BALANCE = parseAbi(["function getEthBalance(address) view returns (uint256)"]);

/** The fixed state of one network: native coin and held tokens by `wallet:symbol`, one call that reverts. */
interface State {
  native: Record<string, bigint>;
  held: Record<string, bigint>;
  failing?: string;
}

const STATES: Record<string, State> = {
  "evm:1": {
    native: { [FIRST]: 1_500_000_000_000_000_000n },
    held: { [`${FIRST}:USDC`]: 2_500_000n, [`${SECOND}:LINK`]: 7_000_000_000_000_000_000n },
    failing: `${SECOND}:WBTC`,
  },
  "evm:56": {
    native: { [FIRST]: 2_000_000_000_000_000_000n },
    held: { [`${FIRST}:USDT`]: 10_000_000_000_000_000_000n },
  },
  "evm:42161": {
    native: { [FIRST]: 500_000_000_000_000_000n },
    held: { [`${FIRST}:ARB`]: 100_000_000_000_000_000_000n, [`${SECOND}:USDC`]: 4_000_000n },
  },
  "evm:10": {
    native: { [SECOND]: 250_000_000_000_000_000n },
    held: { [`${FIRST}:OP`]: 50_000_000_000_000_000_000n },
  },
  "evm:8453": {
    native: { [FIRST]: 100_000_000_000_000_000n },
    held: { [`${FIRST}:USDC`]: 3_000_000n },
  },
};

function answer(network: string, data: Hex): Hex {
  const state = STATES[network] as State;
  const tokens = LISTS[network] ?? [];
  const { args } = decodeFunctionData({ abi: multicall3Abi, data });
  const calls = args[0] as ReadonlyArray<{ target: string; callData: Hex }>;
  const results = calls.map(({ target, callData }) => {
    if (target.toLowerCase() === MULTICALL3.toLowerCase()) {
      const owner = decodeFunctionData({ abi: GET_ETH_BALANCE, data: callData }).args[0];
      const result = state.native[owner] ?? 0n;
      return { success: true, returnData: encodeFunctionResult({ abi: GET_ETH_BALANCE, result }) };
    }
    const owner = decodeFunctionData({ abi: erc20Abi, data: callData }).args[0] as string;
    const symbol = tokens.find((t) => t.address.toLowerCase() === target.toLowerCase())?.symbol;
    if (`${owner}:${symbol}` === state.failing) return { success: false, returnData: "0x" as Hex };
    const result = state.held[`${owner}:${symbol}`] ?? 0n;
    return {
      success: true,
      returnData: encodeFunctionResult({ abi: erc20Abi, functionName: "balanceOf", result }),
    };
  });
  return encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result: results });
}

async function record(network: string) {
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
      recorded.result = answer(network, data);
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: recorded.result }));
    });
  });
  await new Promise<void>((resolve) => node.listen(0, "127.0.0.1", resolve));
  const rpcUrl = `http://127.0.0.1:${(node.address() as AddressInfo).port}`;
  const tokens = (LISTS[network] ?? []).map((t) => t.address);
  const expected = await evmDataHandlers()["evm.balances"]?.({
    rpcUrl,
    addresses: WALLETS,
    tokens,
  });
  node.close();
  return {
    addresses: WALLETS,
    tokens,
    request: recorded.request,
    result: recorded.result,
    expected,
  };
}

function write(name: string, content: object) {
  const file = new URL(`fixtures/evm-data/${name}`, import.meta.url);
  writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
  console.log(`wrote ${file.pathname}`);
}

write("multicall.json", {
  about:
    "Recorded by make-evm-data-fixtures.ts: the eth_call evm.balances sends for two public test-vector wallets and the Ethereum token list of the core, the node's answer and what the sidecar returns. Amounts are fictional.",
  ...(await record("evm:1")),
});
const others: Record<string, object> = {};
for (const network of Object.keys(STATES).filter((key) => key !== "evm:1")) {
  others[network] = await record(network);
}
write("multicall-networks.json", {
  about:
    "Recorded by make-evm-data-fixtures.ts: as multicall.json, for each other default network (N08) by network key, with its token list. Amounts are fictional.",
  ...others,
});
