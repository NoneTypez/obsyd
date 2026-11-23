import { formatPriceRaw, formatTokenShort, formatUsdRaw } from "../../../../core/format";
import type { Lang } from "../../../../core/i18n/lang";
import type { SpotRow } from "../../../../core/spot-service";
import { widestText } from "../balances-view";

/** The assets whose symbol holds the query, in any case; an empty query keeps them all. */
export function findSpot(rows: SpotRow[], query: string): SpotRow[] {
  const needle = query.trim().toUpperCase();
  return needle === "" ? rows : rows.filter((row) => row.asset.includes(needle));
}

export type SpotTexts = Record<"amount" | "price" | "usd", (row: SpotRow) => string>;

/** How each number column of the spot tab writes a row (as the balances tab, E04). */
export function spotTexts(lang: Lang, none: string): SpotTexts {
  return {
    amount: ({ amount }) => formatTokenShort(lang, amount.raw, amount.decimals),
    price: ({ price }) => (price ? formatPriceRaw(lang, price.raw, price.decimals) : none),
    usd: ({ usd }) => (usd ? formatUsdRaw(lang, usd.raw, usd.decimals) : none),
  };
}

/** The widest text of a column over every row: the table draws a window of rows, the reference sizes by all. */
export function widestOf(rows: SpotRow[], text: (row: SpotRow) => string): string {
  return widestText(rows.map(text));
}

/** The selected assets in the order of the rows. */
export function chosenAssets(rows: SpotRow[], selected: ReadonlySet<string>): string[] {
  return rows.filter((row) => selected.has(row.asset)).map((row) => row.asset);
}
