import type { WalletRow, WalletsService } from "../wallets-service";
import type { ScreenSelection } from "./dev-params";
import { demoWallets } from "./wallets-demo";

/** How the wallets screen opens in a reference state: the owner filter, selected rows and the sort. */
export interface WalletsPreset {
  owner: "all" | "pool";
  /** The first rows of the shown order that start selected. */
  selected: number;
  /** A column the reference sorts by, instead of the default (value, descending). */
  sort?: { id: string; desc: boolean };
}

// The reference names its sort columns `label`, `usd` and `upd`; the table calls them so.
const COLUMN: Record<string, string> = { label: "label", usd: "value", upd: "updated" };

export function walletsPreset(dev: ScreenSelection): WalletsPreset | undefined {
  if (dev.screen !== "wallets") return undefined;
  const picked = dev.state === "selected" || dev.state === "pool";
  const preset: WalletsPreset = {
    owner: dev.state === "pool" ? "pool" : "all",
    selected: picked ? 3 : 0,
  };
  const column = COLUMN[dev.extra.by ?? ""];
  if (column && (dev.extra.sort === "asc" || dev.extra.sort === "desc")) {
    preset.sort = { id: column, desc: dev.extra.sort === "desc" };
  }
  return preset;
}

function listOf(state: string | undefined): WalletRow[] {
  if (state === "empty") return [];
  if (state === "long" || state === "many") return demoWallets(state);
  return demoWallets("normal");
}

/** The stand-in wallets: the demo list of the state; loading never answers, error refuses. */
export function createStubWallets(dev: ScreenSelection): WalletsService {
  const rows = listOf(dev.state);
  return {
    list: () => {
      if (dev.state === "loading") return new Promise<WalletRow[]>(() => undefined);
      if (dev.state === "error") return Promise.reject("Storage");
      return Promise.resolve(rows);
    },
    refresh: () => Promise.resolve({ written: rows.length, failed: [] }),
  };
}
