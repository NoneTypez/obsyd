import { describe, expect, it } from "vitest";
import strings from "../../core/i18n/strings.json";
import { EMPTY_FIELDS, type EvmFields, networkOf, refusalText } from "./evm-form";

const FILLED: EvmFields = {
  name: " Fictional Local ",
  chainId: "31337",
  rpc: " http://127.0.0.1:8545 ",
  symbol: " FICT ",
};

const tOf = (lang: "en" | "ru") => (key: string) =>
  (strings[lang] as Record<string, string>)[key] ?? key;

describe("networkOf: the fields the core takes, trimmed, or null", () => {
  it("gives the network of filled fields", () => {
    expect(networkOf(FILLED)).toEqual({
      label: "Fictional Local",
      chainId: 31337,
      rpcUrl: "http://127.0.0.1:8545",
      symbol: "FICT",
    });
  });

  it("refuses empty fields", () => {
    expect(networkOf(EMPTY_FIELDS)).toBeNull();
    expect(networkOf({ ...FILLED, name: "  " })).toBeNull();
    expect(networkOf({ ...FILLED, symbol: "" })).toBeNull();
  });

  it("takes a chain id of whole digits from 1 to 2^53 - 1 only", () => {
    for (const bad of ["0", "-1", "1.5", "1e3", "0x7a69", "9007199254740992", " "]) {
      expect(networkOf({ ...FILLED, chainId: bad }), bad).toBeNull();
    }
    expect(networkOf({ ...FILLED, chainId: "9007199254740991" })?.chainId).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(networkOf({ ...FILLED, chainId: "1" })?.chainId).toBe(1);
  });

  it("takes an http or https address with a host only", () => {
    for (const bad of [
      "rpc.example",
      "ftp://rpc.example",
      "https://",
      "https:///x",
      "https://a b",
    ]) {
      expect(networkOf({ ...FILLED, rpc: bad }), bad).toBeNull();
    }
    expect(networkOf({ ...FILLED, rpc: "https://rpc.arbitrum.example" })?.rpcUrl).toBe(
      "https://rpc.arbitrum.example",
    );
  });

  it("keeps the limits of the core: a name of 64 characters, a symbol of 12", () => {
    expect(networkOf({ ...FILLED, name: "n".repeat(64) })).not.toBeNull();
    expect(networkOf({ ...FILLED, name: "n".repeat(65) })).toBeNull();
    expect(networkOf({ ...FILLED, symbol: "S".repeat(13) })).toBeNull();
  });
});

describe("refusalText: the catalog sentence for each refusal of the core", () => {
  it("puts the answer of the node and the entered chain id in place of the reference example", () => {
    const mismatch = { ChainIdMismatch: { reported: 10 } };
    expect(refusalText(tOf("en"), mismatch, 8453)).toBe(
      "The RPC answered with chain ID 10, not 8453.",
    );
    expect(refusalText(tOf("ru"), mismatch, 8453)).toBe("RPC вернул chain ID 10, а не 8453.");
  });

  it("keeps the reference sentence for the reference numbers", () => {
    expect(refusalText(tOf("en"), { ChainIdMismatch: { reported: 1 } }, 42161)).toBe(
      "The RPC answered with chain ID 1, not 42161.",
    );
  });

  it("says the node did not answer when it or the sidecar is silent", () => {
    expect(refusalText(tOf("en"), "NetworkUnavailable", 1)).toBe("The RPC node did not answer");
    expect(refusalText(tOf("en"), "SidecarUnavailable", 1)).toBe("The RPC node did not answer");
  });

  it("uses the general sentence for any other refusal (Q60)", () => {
    for (const error of ["ChainIdTaken", "Locked", "Storage", "InvalidRpcUrl", new Error("x")]) {
      expect(refusalText(tOf("en"), error, 1)).toBe("Local data could not be read. Try again.");
    }
  });
});
