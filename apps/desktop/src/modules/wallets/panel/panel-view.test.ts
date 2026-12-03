import { describe, expect, it } from "vitest";
import type { PanelToken } from "../../../core/wallets-service";
import { assetLabel, sortTokens, spansNetworks, tokenMark } from "./panel-view";

const token = (asset: string, usd: string | null, network = "evm:1"): PanelToken => ({
  network,
  networkName: network === "evm:1" ? "Ethereum" : "Arbitrum",
  asset,
  amount: { raw: "1", decimals: 0 },
  price: null,
  usd: usd === null ? null : { raw: usd, decimals: 2 },
  found: null,
});

describe("the wallet panel view (W02)", () => {
  it("puts the most valuable token first and the ones without a value last, in their order", () => {
    const rows = [token("A", null), token("B", "5"), token("C", "120"), token("D", null)];
    expect(sortTokens(rows).map((row) => row.asset)).toEqual(["C", "B", "A", "D"]);
  });

  it("names the network only when the rows come from more than one", () => {
    expect(spansNetworks([token("ETH", "1"), token("USDC", "1")])).toBe(false);
    expect(spansNetworks([token("ETH", "1"), token("ETH", "1", "evm:42161")])).toBe(true);
  });

  it("writes the asset alone or with its network, and shortens a contract address", () => {
    const eth = token("ETH", "1", "evm:42161");
    expect(assetLabel(eth, false)).toBe("ETH");
    expect(assetLabel(eth, true)).toBe("ETH · Arbitrum");
    const contract = token("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", null);
    expect(assetLabel(contract, false)).toBe("0xA0b8…eB48");
  });

  it("draws ETH and USDC with their logos and any other asset with its first two letters", () => {
    expect(tokenMark("ETH")).toEqual({ logo: "ethereum" });
    expect(tokenMark("USDC")).toEqual({ logo: "usdc" });
    expect(tokenMark("ARB")).toEqual({ letters: "AR" });
  });
});
