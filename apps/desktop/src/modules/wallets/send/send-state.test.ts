import { describe, expect, it } from "vitest";
import type { TransferQuote } from "../../../core/transfer-service";
import type { PanelToken } from "../../../core/wallets-service";
import {
  addressInvalid,
  feeText,
  refusalKey,
  requestOf,
  type SendAsset,
  sendAssets,
  totalText,
} from "./send-state";

const token = (network: string, networkName: string, asset: string, usd: string | null) =>
  ({
    network,
    networkName,
    asset,
    amount: { raw: "1", decimals: 0 },
    price: null,
    usd: usd === null ? null : { raw: usd, decimals: 0 },
    found: null,
  }) satisfies PanelToken;

const ETH: SendAsset = { value: "evm:1|ETH", network: "evm:1", asset: "ETH", label: "ETH" };
const RECIPIENT = "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8";

const quote = (total: TransferQuote["total"]): TransferQuote => ({
  fee: { raw: "400050000000000", decimals: 18 },
  feeUsd: { raw: "137", decimals: 2 },
  symbol: "ETH",
  total,
});

describe("the assets a wallet can send", () => {
  it("lists the held assets by value, named by symbol on one network", () => {
    const assets = sendAssets([
      token("evm:1", "Ethereum", "USDC", "10"),
      token("evm:1", "Ethereum", "ETH", "900"),
      token("evm:1", "Ethereum", "0x1111111111111111111111111111111111111111", null),
    ]);
    expect(assets.map((asset) => asset.label)).toEqual(["ETH", "USDC"]);
    expect(assets[0]).toEqual(ETH);
  });

  it("names the network of each asset once the wallet holds assets on several", () => {
    const assets = sendAssets([
      token("evm:1", "Ethereum", "ETH", "900"),
      token("evm:42161", "Arbitrum", "ETH", "50"),
    ]);
    expect(assets.map((asset) => asset.label)).toEqual(["ETH · Ethereum", "ETH · Arbitrum"]);
    expect(assets[1]?.value).toBe("evm:42161|ETH");
  });
});

describe("the request", () => {
  it("is ready once the address is an EVM address and the amount a positive number", () => {
    expect(
      requestOf("w1", [ETH], { to: ` ${RECIPIENT} `, asset: ETH.value, amount: "0.40" }),
    ).toEqual({ walletId: "w1", network: "evm:1", asset: "ETH", to: RECIPIENT, amount: "0.40" });
    for (const fields of [
      { to: "0x12ab…zz", asset: ETH.value, amount: "0.40" },
      { to: RECIPIENT, asset: ETH.value, amount: "0" },
      { to: RECIPIENT, asset: ETH.value, amount: "0.00" },
      { to: RECIPIENT, asset: ETH.value, amount: "1,5" },
      { to: RECIPIENT, asset: ETH.value, amount: "" },
      { to: RECIPIENT, asset: "evm:1|USDC", amount: "1" },
    ]) {
      expect(requestOf("w1", [ETH], fields), JSON.stringify(fields)).toBeNull();
    }
  });

  it("calls an address wrong only once something is typed", () => {
    expect(addressInvalid("")).toBe(false);
    expect(addressInvalid("0x12ab…zz")).toBe(true);
    expect(addressInvalid(RECIPIENT)).toBe(false);
    expect(addressInvalid(RECIPIENT.slice(0, 41))).toBe(true);
  });
});

describe("the fee and the total", () => {
  it("shows the fee in the coin and in dollars, and the native total", () => {
    const native = quote({ raw: "40040005", decimals: 8 });
    expect(feeText("en", native)).toBe("0.0004 ETH · $1.37");
    expect(feeText("ru", native)).toBe("0,0004 ETH · 1,37\u00a0$");
    expect(totalText("en", native, "0.40", "ETH")).toBe("0.4004 ETH");
  });

  it("adds the fee to a token amount as two assets", () => {
    expect(totalText("en", quote(null), "25.5", "USDC")).toBe("25.5 USDC + 0.0004 ETH");
  });
});

describe("a refusal", () => {
  it("reads as the node sentence when the network is silent, otherwise as the error sentence", () => {
    expect(refusalKey("NetworkUnavailable")).toBe("rn.err.rpc");
    expect(refusalKey("SidecarUnavailable")).toBe("rn.err.rpc");
    expect(refusalKey("Refused")).toBe("wl.error.text");
    expect(refusalKey(new Error("x"))).toBe("wl.error.text");
  });
});
