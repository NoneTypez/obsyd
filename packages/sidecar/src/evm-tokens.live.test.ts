// The token lists of the core (N02, N08; ADR 0038, 0040) against each default network itself: every contract
// answers with the symbol and the decimals the list says (`chainSymbol` when the asset is named otherwise in the
// list). It asks the public networks, so it runs only by hand:
// `OBSYD_LIVE=1 pnpm vitest run packages/sidecar/src/evm-tokens.live.test.ts`.
import { readFileSync } from "node:fs";
import { createPublicClient, erc20Abi, getAddress, http } from "viem";
import { describe, expect, it } from "vitest";

interface Token {
  symbol: string;
  address: `0x${string}`;
  decimals: number;
  chainSymbol?: string;
}

const LIST = new URL(
  "../../../apps/desktop/src-tauri/src/commands/evm_data/tokens.json",
  import.meta.url,
);
const LISTS = JSON.parse(readFileSync(LIST, "utf8")) as Record<string, Token[]>;
/** The public node of each default network (`DEFAULT_SOURCES` in the core). */
const PUBLIC_RPC: Record<string, string> = {
  "evm:1": "https://ethereum-rpc.publicnode.com",
  "evm:56": "https://bsc-rpc.publicnode.com",
  "evm:42161": "https://arbitrum-one-rpc.publicnode.com",
  "evm:10": "https://optimism-rpc.publicnode.com",
  "evm:8453": "https://base-rpc.publicnode.com",
};

describe.skipIf(!process.env.OBSYD_LIVE)("the token lists of the default networks", () => {
  it("cover exactly the default networks", () => {
    const networks = Object.keys(LISTS).filter((key) => key !== "about");
    expect(networks.sort()).toEqual(Object.keys(PUBLIC_RPC).sort());
  });

  for (const [network, rpc] of Object.entries(PUBLIC_RPC)) {
    it(`names every contract on ${network} by its own symbol and decimals`, async () => {
      const node = createPublicClient({ transport: http(rpc) });
      for (const token of LISTS[network] ?? []) {
        expect(getAddress(token.address)).toBe(token.address);
        const [symbol, decimals] = await Promise.all([
          node.readContract({ address: token.address, abi: erc20Abi, functionName: "symbol" }),
          node.readContract({ address: token.address, abi: erc20Abi, functionName: "decimals" }),
        ]);
        expect({ symbol, decimals }).toEqual({
          symbol: token.chainSymbol ?? token.symbol,
          decimals: token.decimals,
        });
      }
    }, 60_000);
  }
});
