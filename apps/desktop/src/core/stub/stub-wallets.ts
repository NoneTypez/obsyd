import type { WalletPanel, WalletRow, WalletsService } from "../wallets-service";
import type { ScreenSelection } from "./dev-params";
import { type ExportPreset, exportPreset } from "./export-presets";
import { type EvmPreset, evmPreset } from "./stub-evm";
import { createStubGeneration } from "./stub-generate";
import { createStubImport } from "./stub-import";
import { createStubManage, type ManagePreset, managePreset } from "./stub-manage";
import { type SendPreset, sendPreset } from "./stub-transfer";
import { createStubTokens, type TokensPreset, tokensPreset } from "./stub-wallet-tokens";
import {
  selectedOf,
  type WalletMenuPreset,
  type WalletTransferPreset,
  walletMenuPreset,
  walletTransferPreset,
} from "./wallet-menu-presets";
import { demoWallets } from "./wallets-demo";

export type PanelTab = "tokens" | "history";

/** How the wallets screen opens in a reference state: the owner filter, selected rows and the sort. */
export interface WalletsPreset extends ManagePreset {
  owner: "all" | "pool";
  /** The rows that start selected: the ones the reference names (`sel=`), else the first three it shows (the
   * most valuable) in its selected states. */
  selected: string[];
  /** A column the reference sorts by, instead of the default (value, descending). */
  sort?: { id: string; desc: boolean };
  /** The wallet panel the reference opens (W02): on the first wallet, at its tab. */
  panel?: { walletId: string; tab: PanelTab; tokens?: TokensPreset };
  /** The step the generation dialog opens at (W03); the done state runs the batch from its progress. */
  generate?: GenerateStep;
  /** The step the import dialog opens at (W04); later steps run the stub import up to it. */
  import?: ImportStep;
  /** «Add EVM network» (W06) with the reference fields and result. */
  evm?: EvmPreset;
  /** The export dialog (W08) in its reference step; the selection of the page is its scope. */
  export?: ExportPreset;
  /** «Send» (W07) from the first wallet, in its reference step. */
  send?: { walletId: string; start: SendPreset };
  /** The menu of a row or of the selection bar, open (W09). */
  menu?: WalletMenuPreset;
  /** The transfer dialog over the selected wallets (W09). */
  transfer?: WalletTransferPreset;
}

export type GenerateStep = "config" | "preview" | "progress";
export type ImportStep = "pick" | "selected" | "loading" | "report" | "allrejected";

const IMPORT = /^import-(pick|selected|loading|report|allrejected)$/;

const GENERATE: Record<string, GenerateStep> = {
  "gen-config": "config",
  "gen-preview": "preview",
  "gen-progress": "progress",
  "gen-done": "progress",
};

const PANEL = /^wallet-panel(-loading|-error|-empty|-hidden|-token-menu|-add|-add-error|-add-ok)?$/;

/** The reference panel shows the first wallet of the list; its empty state is the empty history. */
function panelOf(dev: ScreenSelection): WalletsPreset["panel"] {
  const first = listOf(dev.state)[0];
  if (!first || !PANEL.test(dev.overlay ?? "")) return undefined;
  const history = dev.overlay === "wallet-panel-empty" || dev.extra.tab === "history";
  const tokens = tokensPreset(dev.overlay);
  return { walletId: first.id, tab: history ? "history" : "tokens", ...(tokens ? { tokens } : {}) };
}

// The reference names its sort columns `label`, `usd` and `upd`; the table calls them so.
const COLUMN: Record<string, string> = { label: "label", usd: "value", upd: "updated" };

/** The first `count` wallets of the default order (value, descending; ties keep the order of the data). */
function mostValuable(rows: WalletRow[], count: number): string[] {
  const cents = (row: WalletRow) => Number(row.usd?.raw ?? -1);
  return [...rows]
    .sort((a, b) => cents(b) - cents(a))
    .slice(0, count)
    .map((row) => row.id);
}

export function walletsPreset(dev: ScreenSelection): WalletsPreset | undefined {
  if (dev.screen !== "wallets") return undefined;
  const owner = dev.state === "pool" ? "pool" : "all";
  const shown = listOf(dev.state).filter((row) => owner === "all" || row.profile === null);
  const picked = dev.state === "selected" || dev.state === "pool";
  const named = selectedOf(dev.extra.sel, shown);
  const preset: WalletsPreset = {
    owner,
    selected: named ?? (picked ? mostValuable(shown, 3) : []),
  };
  const menu = walletMenuPreset(dev, preset.selected);
  if (menu) preset.menu = menu;
  const transfer = walletTransferPreset(dev, preset.selected);
  if (transfer) preset.transfer = transfer;
  const column = COLUMN[dev.extra.by ?? ""];
  if (column && (dev.extra.sort === "asc" || dev.extra.sort === "desc")) {
    preset.sort = { id: column, desc: dev.extra.sort === "desc" };
  }
  const panel = panelOf(dev);
  if (panel) preset.panel = panel;
  const generate = GENERATE[dev.overlay ?? ""];
  if (generate) preset.generate = generate;
  const step = IMPORT.exec(dev.overlay ?? "")?.[1];
  if (step) preset.import = step as ImportStep;
  const evm = evmPreset(dev.overlay);
  if (evm) preset.evm = evm;
  const exporting = dev.overlay?.startsWith("export") ? exportPreset(dev) : undefined;
  if (exporting) preset.export = exporting;
  const send = sendPreset(dev.overlay);
  const first = listOf(dev.state)[0];
  if (send && first) preset.send = { walletId: first.id, start: send };
  return { ...preset, ...managePreset(dev.overlay, listOf(dev.state)) };
}

function listOf(state: string | undefined): WalletRow[] {
  if (state === "empty") return [];
  if (state === "long" || state === "many") return demoWallets(state);
  return demoWallets("normal");
}

/** The demo panel of the reference: loading never answers, error refuses, empty has no history. */
function panelFor(overlay: string | undefined, panel: WalletPanel): Promise<WalletPanel> {
  if (overlay === "wallet-panel-loading") return new Promise<WalletPanel>(() => undefined);
  if (overlay === "wallet-panel-error") return Promise.reject("Storage");
  return Promise.resolve(overlay === "wallet-panel-empty" ? { ...panel, history: [] } : panel);
}

/** The stand-in wallets: the demo list of the state; loading never answers, error refuses. */
export function createStubWallets(dev: ScreenSelection): WalletsService {
  const rows = listOf(dev.state);
  const tokens = createStubTokens(tokensPreset(dev.overlay) !== undefined);
  return {
    list: () => {
      if (dev.state === "loading") return new Promise<WalletRow[]>(() => undefined);
      if (dev.state === "error") return Promise.reject("Storage");
      return Promise.resolve(rows);
    },
    refresh: () => Promise.resolve({ written: rows.length, failed: [] }),
    panel: () => panelFor(dev.overlay, tokens.panel()),
    refreshWallet: () => Promise.resolve(),
    setTokenHidden: tokens.setTokenHidden,
    addToken: tokens.addToken,
    tokenNetworks: tokens.tokenNetworks,
    ...createStubGeneration(dev.overlay),
    ...createStubImport(dev.overlay),
    ...createStubManage(),
    // The stub core has no timer: it never refreshes on its own.
    onRefresh: () => () => undefined,
  };
}
