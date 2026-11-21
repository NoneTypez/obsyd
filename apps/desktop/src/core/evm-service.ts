import type { ChainError, EvmNetwork, NewEvmNetwork } from "./bindings";

export type { ChainError, EvmNetwork, NewEvmNetwork };

/**
 * Own EVM networks (WL-08, W06, ADR 0047). The core asks the RPC for its chain id and stores the network only when
 * it equals the entered one; a refusal rejects with a `ChainError` and stores nothing.
 */
export interface EvmService {
  add: (network: NewEvmNetwork) => Promise<EvmNetwork>;
}
