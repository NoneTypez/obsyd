import type {
  AddedToken,
  ChainKey,
  FoundMark,
  GenerationReport,
  HiddenToken,
  ImportSummary,
  KeyFileInfo,
  LineRefusal,
  PanelToken_Serialize,
  PanelTx_Serialize,
  RefreshReport,
  RevealedKey,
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
export type {
  AddedToken,
  FoundMark,
  GenerationReport,
  HiddenToken,
  ImportSummary,
  KeyFileInfo,
  LineRefusal,
  RefreshReport,
  RevealedKey,
  UsdAmount,
};

/**
 * A batch to generate (W03, ADR 0044): stored network keys (the core takes those it can make keys for, see
 * `networks`) and wallets per network, 1 to 1000.
 */
/** An EVM network the core reads, for «Add token by contract» (W11): its key `evm:<chain id>` and its name. */
export interface TokenNetwork {
  network: string;
  name: string;
}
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
  /** The refresh button of the panel: the history of this wallet, then its balances with a token search (N09). */
  refreshWallet: (walletId: string) => Promise<void>;
  /**
   * Hides (`true`) or shows (`false`) a found token in every wallet, or gives it back to the spam rule (`null`)
   * (N09, W11 ADR 0103). `token` is the core's name of it (`FoundMark.token`, `HiddenToken.token`).
   */
  setTokenHidden: (network: string, token: string, hidden: boolean | null) => Promise<void>;
  /** «Add token by contract» (W11): the core describes the token and keeps it on the wallet, shown. */
  addToken: (walletId: string, network: string, contract: string) => Promise<AddedToken>;
  /** The EVM networks the core reads, in its order: where a token can be added by its contract. */
  tokenNetworks: () => Promise<TokenNetwork[]>;
  /** The networks the core can make keys for, as stored network keys. */
  networks: () => Promise<string[]>;
  /** Makes the batch in the pool; counts per network come back, keys stay in the core. */
  generate: (request: GenerateRequest) => Promise<GenerationReport>;
  /** Stops the running batch; it stores nothing and `generate` refuses with `Cancelled`. */
  cancelGenerate: () => Promise<void>;
  /** The progress of the running batch; returns the function that stops listening. */
  onGenerateProgress: (listener: (done: number, total: number) => void) => () => void;
  /**
   * The system "Open" dialog for a key file (W04, ADR 0045): the core keeps the path; the window gets the name and
   * the non-blank lines, or `null` when the dialog was closed.
   */
  pickKeyFile: () => Promise<KeyFileInfo | null>;
  /** Imports the chosen file; refused lines come back by number and reason, keys stay in the core. */
  importKeys: () => Promise<ImportSummary>;
  /** Stops the running import; it stores nothing and `importKeys` refuses with `Cancelled`. */
  cancelImport: () => Promise<void>;
  /** The progress of the running import in non-blank lines; returns the function that stops listening. */
  onImportProgress: (listener: (done: number, total: number) => void) => () => void;
  /** «Delete file» after an import: the core deletes the file by the path it kept. */
  deleteKeyFile: () => Promise<void>;
  /** «Keep file» or a closed dialog: the core forgets the file. */
  forgetKeyFile: () => Promise<void>;
  /**
   * «Assign to profile» (W05, ADR 0046): every wallet to the profile, or to the pool with `null`; all or none. A
   * profile holds one wallet per network: a second one refuses with `ProfileChainTaken`.
   */
  assign: (walletIds: string[], profileId: string | null) => Promise<void>;
  /** «Delete»: the wallets and their keys, all or none. */
  remove: (walletIds: string[]) => Promise<void>;
  /** «Show key» after the master password again; `WrongPassword` refuses. The key lives in the dialog only. */
  revealKey: (walletId: string, password: string) => Promise<RevealedKey>;
  /** The core hides a revealed key (its time ran out, or the vault locked); returns the function that stops. */
  onRevealExpired: (listener: (id: number) => void) => () => void;
  /**
   * A balance refresh began (`true`) or ended (`false`), from the button or the core's own timer every five minutes
   * (D02, ADR 0048); returns the function that stops listening.
   */
  onRefresh: (listener: (running: boolean) => void) => () => void;
}

/** The core names its networks with `ChainKey`; the window keeps them as stored network keys. */
export const asChainKeys = (chains: string[]) => chains as ChainKey[];
