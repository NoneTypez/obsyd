import type { AccountRow, ExchangeRow, ExchangesService } from "../exchanges-service";
import type { ScreenSelection } from "./dev-params";
import { demoAccounts } from "./exchange-accounts-demo";
import { DEMO_SHARED_WITH } from "./exchange-addresses-demo";
import {
  type OrderPreset,
  orderPreset,
  type SalePreset,
  SPOT_OVERLAYS,
  salePreset,
} from "./spot-presets";

/** The overlays of the reference exchange card: accounts (E03), deposit addresses (E05) and the transfer (E06). */
const OVERLAYS = [
  ...["account-add", "acc-menu", "acc-remove", "perm-info", "transfer"],
  ...["addr-edit", "addr-edit-dup", "addr-menu", "addr-clear", "skipped", "skipped-empty"],
  ...["csv-pick", "csv-selected", "csv-loading", "csv-report", "csv-allrejected"],
  ...["pull-loading", "pull-partial", "pull-unsupported"],
  ...SPOT_OVERLAYS,
] as const;
export type CardOverlay = (typeof OVERLAYS)[number];

/** The tabs a reference state opens (E04: balances, E05: addresses, E07: spot); without one, the accounts tab. */
export type CardTabPreset = "balances" | "addresses" | "spot";

/** How the reference opens an exchange card: the exchange, its tab, an overlay on an account, the sort of the table. */
export interface CardPreset {
  exchange: string;
  tab?: CardTabPreset;
  overlay?: CardOverlay;
  /** The account of the overlay (`a0` is the main account of the reference). */
  target?: string;
  /** The direction of the reference transfer dialog (`dir=`; E06). */
  direction?: "deposit" | "withdraw";
  /** A column the reference sorts by, instead of the default (balance, descending). */
  sort?: { id: string; desc: boolean };
  /** The addresses tab shows the wallets without an address only (reference state `missing`, E05). */
  missing?: boolean;
  /** The first three rows of the addresses tab are selected (reference state `selected`, E05); on the spot tab,
   * the five assets of the reference sale (E07). */
  selected?: boolean;
  /** The assets the reference spot tab selects and sells (E07). */
  chosen?: string[];
  /** The reference order dialog (E07). */
  order?: OrderPreset;
  /** The reference step of the sale (E07). */
  sale?: SalePreset;
  /** The fields of the reference `addr-edit` dialog; `takenBy` names the owner in `addr-edit-dup` (E05). */
  addressForm?: ReferenceAddressForm;
  /** The fields of the reference `account-add` dialog. */
  // check:secrets-allow: the type of the reference demo form, fictional values
  form?: { label: string; uid: string; apiKey: string; apiSecret: string };
}

/** The reference address dialog: the wallet by its label, cut addresses as the prototype draws them. */
export interface ReferenceAddressForm {
  wallet: string;
  accountId: string;
  network: string;
  address: string;
  memo: string;
  takenBy?: string;
}

const ADDRESS_FORM: ReferenceAddressForm = {
  wallet: "Farm 040 · EVM",
  accountId: "a6",
  network: "evm:42161",
  address: "0x2e77…a9d1",
  memo: "",
};
const ADDRESS_DUP: ReferenceAddressForm = {
  ...ADDRESS_FORM,
  address: "0x9a03…f5c8",
  takenBy: DEMO_SHARED_WITH,
};

/** What the reference `account-add` dialog shows: fictional, the key cut as the prototype draws it. */
const REFERENCE_FORM = {
  label: "Farm 043 deposit",
  uid: "48211502",
  apiKey: "Sub0vGLd5…p7Qa",
  // check:secrets-allow: the reference demo field, fictional
  apiSecret: "secret-demo-value",
};

// The reference names its sort columns `label`, `wallets` and `usd` (accounts), `sym`, `free` and `usd`
// (balances, E04) and `wallet` (addresses, E05); the tables call them so.
const COLUMNS = new Set(["label", "wallets", "usd", "sym", "free", "wallet", "amount", "accounts"]);

// The five assets of the reference sale (prototype `exSell.rows`).
const SALE_ASSETS = ["ARB", "OP", "TIA", "JUP", "PYTH"];

export function cardPreset(dev: ScreenSelection): CardPreset | undefined {
  if (dev.screen !== "exchange") return undefined;
  const preset: CardPreset = { exchange: dev.extra.ex ?? "binance" };
  const tab = dev.extra.tab;
  if (tab === "balances" || tab === "addresses" || tab === "spot") preset.tab = tab;
  if (preset.tab === "addresses" && dev.state === "missing") preset.missing = true;
  if (preset.tab !== undefined && preset.tab !== "balances" && dev.state === "selected") {
    preset.selected = true;
  }
  const overlay = OVERLAYS.find((name) => name === dev.overlay);
  if (overlay) preset.overlay = overlay;
  if (overlay === "transfer") {
    preset.direction = dev.extra.dir === "withdraw" ? "withdraw" : "deposit";
  }
  if (overlay === "account-add") preset.form = REFERENCE_FORM;
  if (overlay === "addr-edit") preset.addressForm = ADDRESS_FORM;
  if (overlay === "addr-edit-dup") preset.addressForm = ADDRESS_DUP;
  const order = orderPreset(overlay);
  if (order) preset.order = order;
  const sale = salePreset(overlay);
  if (sale) preset.sale = sale;
  if (preset.tab === "spot" && (preset.selected || sale)) preset.chosen = SALE_ASSETS;
  if (dev.extra.target) preset.target = dev.extra.target;
  const by = dev.extra.by ?? "";
  if (COLUMNS.has(by) && (dev.extra.sort === "asc" || dev.extra.sort === "desc")) {
    preset.sort = { id: by, desc: dev.extra.sort === "desc" };
  }
  return preset;
}

/** The accounts the card of the reference state starts with: the main one only in the empty state. */
function startAccounts(state: string | undefined): AccountRow[] {
  if (state === "long") return demoAccounts("long");
  const all = demoAccounts("normal");
  return state === "empty" ? all.slice(0, 1) : all;
}

const MAIN_RIGHTS = { read: true, spot: true, withdraw: false };

/**
 * The stand-in card of an exchange: the reference accounts on every connected exchange of the reference (the
 * prototype shows the same table on each), the main account alone on one connected here. Changes live in memory.
 */
export function stubCard(dev: ScreenSelection, rows: () => ExchangeRow[]) {
  const accounts = new Map<string, AccountRow[]>();
  const of = (exchange: string): AccountRow[] => {
    const known = accounts.get(exchange);
    if (known) return known;
    const fresh = startAccounts(state);
    accounts.set(exchange, fresh);
    return fresh;
  };
  // The state of a reference card is that of its tab: on another tab the accounts answer (E04).
  const state = (dev.extra.tab ?? "accounts") === "accounts" ? dev.state : "normal";
  const card: ExchangesService["card"] = (exchange) => {
    if (state === "loading") return new Promise(() => undefined);
    if (state === "error") return Promise.reject("Refused");
    if (!rows().some((row) => row.exchange === exchange)) return Promise.reject("UnknownAccount");
    return Promise.resolve([...of(exchange)]);
  };
  return {
    card,
    /** A main account connected here: the card starts with it alone. */
    connected: (exchange: string, id: string, label: string) => {
      const main: AccountRow = {
        ...{ id, kind: "main", label, uid: null, rights: MAIN_RIGHTS },
        ...{ wallets: 0, usd: null },
      };
      accounts.set(exchange, [main]);
    },
    add: (exchange: string, row: AccountRow) => {
      const list = of(exchange);
      if (row.uid !== null && list.some((a) => a.uid === row.uid)) return "UidTaken";
      list.push(row);
      return null;
    },
    remove: (id: string) => {
      for (const [exchange, list] of accounts) {
        const kept = list.filter((a) => a.id !== id);
        if (kept.length !== list.length) {
          accounts.set(exchange, kept);
          return exchange;
        }
      }
      return null;
    },
  };
}
