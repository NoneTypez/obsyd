import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

const NETWORK = {
  label: "Fictional",
  chainId: 31337,
  rpcUrl: "http://127.0.0.1:8545",
  symbol: "FICT",
};

describe("own EVM networks in the real core (W06)", () => {
  it("sends the network to add_evm_chain and gives back the stored one", async () => {
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      return { id: "c1", ...NETWORK };
    });
    expect(await createTauriCore().evm.add(NETWORK)).toEqual({ id: "c1", ...NETWORK });
    expect(calls).toEqual([{ command: "add_evm_chain", args: { network: NETWORK } }]);
  });

  it("refuses with the error of the core, the chain id the node answered included", async () => {
    mockIPC(() => {
      throw { ChainIdMismatch: { reported: 1 } };
    });
    await expect(createTauriCore().evm.add(NETWORK)).rejects.toEqual({
      ChainIdMismatch: { reported: 1 },
    });
  });
});
