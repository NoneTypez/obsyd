import type { TransferDirection } from "../transfers-service";
import type { ScreenSelection } from "./dev-params";

/** The menu the reference holds open on the wallets screen (W09): of a row (`target`) or of the selection bar,
 * with one of its exchange submenus open; `ids` are the wallets it acts on. */
export interface WalletMenuPreset {
  target?: string;
  sub?: TransferDirection;
  ids: string[];
}

/** The transfer dialog the reference opens from the wallets screen: the wallets, the exchange, the token and the
 * amount as typed. */
export interface WalletTransferPreset {
  direction: TransferDirection;
  exchange: string;
  walletIds: string[];
  start: { token?: string; amount?: string };
}

const directionOf = (text: string | undefined): TransferDirection | undefined =>
  text === "deposit" || text === "withdraw" ? text : undefined;

/** The rows the reference names in `sel=`: ids, or `*` for every row of the list; none without it. */
export function selectedOf(
  sel: string | undefined,
  rows: readonly { id: string }[],
): string[] | undefined {
  if (!sel) return undefined;
  if (sel === "*") return rows.map((row) => row.id);
  return sel.split(",");
}

/** `overlay=wallet-menu` (`row-menu` on the profiles screen, P06): on the row `target=` (the whole selection
 * when the row is in it), or on the bar. */
export function walletMenuPreset(
  dev: ScreenSelection,
  selected: string[],
  overlay = "wallet-menu",
): WalletMenuPreset | undefined {
  if (dev.overlay !== overlay) return undefined;
  const target = dev.extra.target;
  const sub = directionOf(dev.extra.sub);
  const ids = target && !selected.includes(target) ? [target] : selected;
  return { ids, ...(target ? { target } : {}), ...(sub ? { sub } : {}) };
}

/** `overlay=transfer` with `dir=`, `ex=`, `tok=` and `amt=`: the dialog over the selected wallets. */
export function walletTransferPreset(
  dev: ScreenSelection,
  selected: string[],
): WalletTransferPreset | undefined {
  if (dev.overlay !== "transfer") return undefined;
  const { tok, amt } = dev.extra;
  return {
    direction: directionOf(dev.extra.dir) ?? "deposit",
    exchange: dev.extra.ex ?? "binance",
    walletIds: selected,
    start: { ...(tok ? { token: tok } : {}), ...(amt ? { amount: amt } : {}) },
  };
}
