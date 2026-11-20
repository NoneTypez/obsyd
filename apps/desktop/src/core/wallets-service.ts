import type {
  ChainKey,
  GenerationReport,
  PanelToken_Serialize,
  PanelTx_Serialize,
  RefreshReport,
  UsdAmount,
  WalletPanel_Serialize,
  WalletRow_Serialize,
} from "./bindings";

/** One wallet of the list as the core sends it (W01, ADR 0041): public data, an exact value, an ISO UTC time. */
export type WalletRow = WalletRow_Serialize;
/** The tokens and the history of one wallet for its panel (W02, ADR 0043): exact amounts, network names. */
export type WalletPanel = WalletPanel_Serialize;
export type PanelToken = PanelToken_Serialize;
export type PanelTx = PanelTx_Serialize;
export type { GenerationReport, RefreshReport, UsdAmount };

/**
 * A batch to generate (W03, ADR 0044): stored network keys (the core takes those it can make keys for, see
 * `networks`) and wallets per network, 1 to 1000.
 */
export interface GenerateRequest {
  chains: string[];
  count: number;
}

/**
 * The wallets of the vault (WL-01, WL-02). The list comes whole; the window filters, searches and sorts it, and
 * rounds the value only for the screen (`formatUsdRaw`).
 */
export interface WalletsService {
  list: () => Promise<WalletRow[]>;
  /** «Refresh balances»: every EVM wallet, then the prices and the values; names the sources that were silent. */
  refresh: () => Promise<RefreshReport>;
  /** The panel of one wallet: its tokens over every network and its newest history. */
  panel: (walletId: string) => Promise<WalletPanel>;
  /** The refresh button of the panel: the balances of this wallet, then its history. */
  refreshWallet: (walletId: string) => Promise<void>;
  /** The networks the core can make keys for, as stored network keys. */
  networks: () => Promise<string[]>;
  /** Makes the batch in the pool; counts per network come back, keys stay in the core. */
  generate: (request: GenerateRequest) => Promise<GenerationReport>;
  /** Stops the running batch; it stores nothing and `generate` refuses with `Cancelled`. */
  cancelGenerate: () => Promise<void>;
  /** The progress of the running batch; returns the function that stops listening. */
  onGenerateProgress: (listener: (done: number, total: number) => void) => () => void;
}

/** The core names its networks with `ChainKey`; the window keeps them as stored network keys. */
export const asChainKeys = (chains: string[]) => chains as ChainKey[];
