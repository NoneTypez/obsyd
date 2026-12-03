import type {
  HiddenToken,
  PanelToken,
  TokenNetwork,
  WalletPanel,
  WalletsService,
} from "../wallets-service";
import { demoWalletPanel } from "./wallet-panel-demo";

/** «Add token by contract» as a state opens it (the shape of `modules/wallets/panel` `AddTokenStart`). */
export interface AddTokenPreset {
  network: string;
  contract: string;
  phase: { kind: "form" } | { kind: "refused"; error: string } | { kind: "added"; name: string };
}

/** What stands open over the tokens tab of the panel (W11, no reference state: our own, ADR 0103). */
export type TokensPreset =
  | { open: "hidden" }
  | { open: "menu" }
  | { open: "add"; add: AddTokenPreset };

const NETWORK = { network: "evm:1", networkName: "Ethereum" };
// Fictional tokens on fictional contracts: one the person showed, two hidden.
const SHOWN = "0x1111111111111111111111111111111111111111";
const SPAM = "0x2222222222222222222222222222222222222222";
const MINE = "0x3333333333333333333333333333333333333333";
/** A contract of the add states, fictional. */
export const STUB_CONTRACT = "0x4444444444444444444444444444444444444444";

const NETWORKS: TokenNetwork[] = [
  { network: "evm:1", name: "Ethereum" },
  { network: "evm:56", name: "BSC" },
  { network: "evm:42161", name: "Arbitrum" },
  { network: "evm:10", name: "Optimism" },
  { network: "evm:8453", name: "Base" },
];

function hidden(token: string, asset: string, raw: string, byYou: boolean): HiddenToken {
  return { ...NETWORK, token, asset, amount: { raw, decimals: 2 }, byYou };
}

/** The reference panel with the found tokens of W11: AIRX shown by the person, BONUSDROP and LOOT hidden. */
export function demoTokensPanel(): WalletPanel {
  const panel = demoWalletPanel();
  const airx: PanelToken = {
    ...NETWORK,
    asset: "AIRX",
    amount: { raw: "250000", decimals: 2 },
    price: null,
    usd: null,
    found: { token: SHOWN, shownByYou: true },
  };
  return {
    ...panel,
    tokens: [...panel.tokens, airx],
    hidden: [hidden(SPAM, "BONUSDROP", "1000000", false), hidden(MINE, "LOOT", "12500", true)],
  };
}

const OPEN: Record<string, TokensPreset> = {
  "wallet-panel-hidden": { open: "hidden" },
  "wallet-panel-token-menu": { open: "menu" },
  "wallet-panel-add": {
    open: "add",
    add: { network: "evm:56", contract: "", phase: { kind: "form" } },
  },
  "wallet-panel-add-error": {
    open: "add",
    add: {
      network: "evm:56",
      contract: STUB_CONTRACT,
      phase: { kind: "refused", error: "NotAToken" },
    },
  },
  "wallet-panel-add-ok": {
    open: "add",
    add: { network: "evm:56", contract: STUB_CONTRACT, phase: { kind: "added", name: "FICT" } },
  },
};

/** The overlay over the tokens tab a state names, if any. */
export function tokensPreset(overlay: string | undefined): TokensPreset | undefined {
  return OPEN[overlay ?? ""];
}

/** Moves a token between the shown rows and the hidden list, as the core's choice would. */
function chosen(panel: WalletPanel, token: string, hide: boolean | null): WalletPanel {
  const shown = panel.tokens.find((row) => row.found?.token === token);
  const kept = panel.hidden.find((row) => row.token === token);
  if (hide !== false && shown) {
    const { network, networkName, asset, amount } = shown;
    const moved = { network, networkName, token, asset, amount, byYou: hide === true };
    return {
      ...panel,
      tokens: panel.tokens.filter((row) => row !== shown),
      hidden: [...panel.hidden, moved],
    };
  }
  if (hide === false && kept) {
    const { network, networkName, asset, amount } = kept;
    const back: PanelToken = {
      network,
      networkName,
      asset,
      amount,
      price: null,
      usd: null,
      found: { token, shownByYou: true },
    };
    return {
      ...panel,
      tokens: [...panel.tokens, back],
      hidden: panel.hidden.filter((row) => row !== kept),
    };
  }
  return panel;
}

type TokenMethods = Pick<WalletsService, "setTokenHidden" | "addToken" | "tokenNetworks">;

/**
 * The found tokens of the stub panel: the token states keep the choices in memory; a contract of the BSC list
 * (its USDT) is refused as listed, any other is FICT.
 */
export function createStubTokens(withFound: boolean): TokenMethods & { panel: () => WalletPanel } {
  let panel = withFound ? demoTokensPanel() : demoWalletPanel();
  return {
    panel: () => panel,
    setTokenHidden: (_network, token, hide) => {
      panel = chosen(panel, token, hide);
      return Promise.resolve();
    },
    addToken: (_walletId, _network, contract) =>
      contract.toLowerCase() === "0x55d398326f99059ff775485246999027b3197955"
        ? Promise.reject("TokenListed")
        : Promise.resolve({ name: "FICT" }),
    tokenNetworks: () => Promise.resolve(NETWORKS),
  };
}
