// The token list of the core (N02, ADR 0038) against Ethereum itself: every contract answers with the symbol and
// the decimals the list says. It asks the public network, so it runs only by hand:
// `OBSYD_LIVE=1 pnpm vitest run packages/sidecar/src/evm-tokens.live.test.ts`.
import { readFileSync } from "node:fs";
import { createPublicClient, erc20Abi, getAddress, http } from "viem";
import { describe, expect, it } from "vitest";

interface Token {
  symbol: string;
  address: `0x${string}`;
  decimals: number;
}

const LIST = new URL(
  "../../../apps/desktop/src-tauri/src/commands/evm_data/tokens.json",
  import.meta.url,
);
const TOKENS = JSON.parse(readFileSync(LIST, "utf8"))["evm:1"] as Token[];
const PUBLIC_RPC = "https://ethereum-rpc.publicnode.com";

describe.skipIf(!process.env.OBSYD_LIVE)("the Ethereum token list", () => {
  it("names every contract by its own symbol and decimals", async () => {
    const node = createPublicClient({ transport: http(PUBLIC_RPC) });
    for (const token of TOKENS) {
      expect(getAddress(token.address)).toBe(token.address);
      const [symbol, decimals] = await Promise.all([
        node.readContract({ address: token.address, abi: erc20Abi, functionName: "symbol" }),
        node.readContract({ address: token.address, abi: erc20Abi, functionName: "decimals" }),
      ]);
      expect({ symbol, decimals }).toEqual({ symbol: token.symbol, decimals: token.decimals });
    }
  }, 60_000);
});
