import { commands } from "../bindings";
import type { WalletsService } from "../wallets-service";

type TokenMethods = Pick<WalletsService, "setTokenHidden" | "addToken" | "tokenNetworks">;

/** The found tokens of the wallet panel over the Rust core (N09, W11 ADR 0103). */
export function walletTokensCore(): TokenMethods {
  return {
    setTokenHidden: async (network, token, hidden) => {
      await commands.setTokenHidden({ network, token, hidden });
    },
    addToken: (walletId, network, contract) =>
      commands.addWalletToken({ walletId, network, contract }),
    // The networks of the settings screen (S02) are the ones the core reads; the EVM ones take a contract.
    tokenNetworks: async () => {
      const rows = await commands.listNetworkSources();
      return rows
        .filter((row) => row.network.startsWith("evm:"))
        .map((row) => ({ network: row.network, name: row.name }));
    },
  };
}
