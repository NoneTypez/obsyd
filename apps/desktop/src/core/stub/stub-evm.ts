import type { EvmService } from "../evm-service";

/** The fields and the result a reference state opens «Add EVM network» with (the shape of `ui/evm` `EvmStart`). */
export interface EvmPreset {
  fields: { name: string; chainId: string; rpc: string; symbol: string };
  phase:
    | { kind: "form" }
    | { kind: "refused"; error: { ChainIdMismatch: { reported: number } } }
    | { kind: "added" };
}

// The first own network of the prototype (`data.js` `evmNetworks[0]`); the refusal is the node of chain 1.
const REFERENCE = {
  name: "Arbitrum One",
  chainId: "42161",
  rpc: "https://rpc.arbitrum.example",
  symbol: "ETH",
};

/** The dialog of W06 the reference opens from `overlay=evm-add|evm-add-error|evm-add-ok`. */
export function evmPreset(overlay: string | undefined): EvmPreset | undefined {
  if (overlay === "evm-add") return { fields: REFERENCE, phase: { kind: "form" } };
  if (overlay === "evm-add-error") {
    return {
      fields: REFERENCE,
      phase: { kind: "refused", error: { ChainIdMismatch: { reported: 1 } } },
    };
  }
  if (overlay === "evm-add-ok") return { fields: REFERENCE, phase: { kind: "added" } };
  return undefined;
}

/** The stand-in: every RPC confirms the entered chain id; a chain id added before refuses, as in the core. */
export function createStubEvm(): EvmService {
  const added = new Set<number>();
  return {
    add: (network) => {
      if (added.has(network.chainId)) return Promise.reject("ChainIdTaken");
      added.add(network.chainId);
      return Promise.resolve({ id: `evm-${network.chainId}`, ...network });
    },
  };
}
