import { describe, expect, it } from "vitest";
import { createStubEvm, evmPreset } from "./stub-evm";

const NETWORK = {
  label: "Fictional",
  chainId: 31337,
  rpcUrl: "http://127.0.0.1:8545",
  symbol: "FICT",
};

describe("the stub own networks", () => {
  it("opens the three reference states with the reference fields", () => {
    const fields = {
      name: "Arbitrum One",
      chainId: "42161",
      rpc: "https://rpc.arbitrum.example",
      symbol: "ETH",
    };
    expect(evmPreset("evm-add")).toEqual({ fields, phase: { kind: "form" } });
    expect(evmPreset("evm-add-error")).toEqual({
      fields,
      phase: { kind: "refused", error: { ChainIdMismatch: { reported: 1 } } },
    });
    expect(evmPreset("evm-add-ok")).toEqual({ fields, phase: { kind: "added" } });
    expect(evmPreset("assign")).toBeUndefined();
  });

  it("adds a network once and refuses its chain id again", async () => {
    const evm = createStubEvm();
    await expect(evm.add(NETWORK)).resolves.toMatchObject({ chainId: 31337, label: "Fictional" });
    await expect(evm.add({ ...NETWORK, label: "Again" })).rejects.toBe("ChainIdTaken");
  });
});
