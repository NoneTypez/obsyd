import type { TokenAmount } from "../../../core/bindings";
import type { BalanceRow } from "../../../core/exchanges-service";
import type { LogoName } from "../../../ui/brand/Logo";

/** A row of the balances table: its id is its place, so a symbol listed twice (the reference `many`) stays apart. */
export interface BalanceItem {
  id: string;
  row: BalanceRow;
}

export function balanceItems(rows: BalanceRow[]): BalanceItem[] {
  return rows.map((row, index) => ({ id: `${index}:${row.asset}`, row }));
}

/** The assets whose symbol holds the query, in any case; an empty query keeps them all. */
export function findBalances(items: BalanceItem[], query: string): BalanceItem[] {
  const needle = query.trim().toUpperCase();
  return needle === "" ? items : items.filter((item) => item.row.asset.includes(needle));
}

// Every amount is brought to one scale so that amounts of any scale compare exactly.
const SCALE = 60;

/** An exact amount as one whole number for sorting. */
export function amountSortKey(amount: TokenAmount): bigint {
  const value = BigInt(amount.raw);
  return amount.decimals <= SCALE
    ? value * 10n ** BigInt(SCALE - amount.decimals)
    : value / 10n ** BigInt(amount.decimals - SCALE);
}

// The coins of the networks and USDC have a logo (prototype `tokLogo`); any other asset is two letters.
const LOGOS: Record<string, LogoName> = {
  ETH: "ethereum",
  BTC: "bitcoin",
  SOL: "solana",
  TON: "ton",
  SUI: "sui",
  ATOM: "cosmos",
  USDC: "usdc",
};

export function assetLogo(asset: string): LogoName | null {
  return LOGOS[asset] ?? null;
}

let canvas: CanvasRenderingContext2D | null | undefined;

/** How wide a text is drawn in the font of the page (once its fonts are loaded); its length where nothing can draw
 * (tests). */
function drawnWidth(text: string): number {
  if (canvas === undefined) {
    canvas =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  if (!canvas) return text.length;
  // The size of the text of a row (the --text-base token) in the family of the page.
  const size = getComputedStyle(document.documentElement).getPropertyValue("--text-base").trim();
  canvas.font = `${size} ${getComputedStyle(document.body).fontFamily}`;
  return canvas.measureText(text).width;
}

/** The widest of the texts as drawn: the table draws a window of rows, the reference sizes its columns by all of
 * them (as P01), so every row keeps room for this one. */
export function widestText(texts: string[], width: (text: string) => number = drawnWidth): string {
  return texts.reduce((wide, next) => (width(next) > width(wide) ? next : wide), "");
}
