import { useEffect, useState } from "react";
import { formatPriceRaw, formatTokenShort, formatUsdRaw } from "../../../core/format";
import type { Lang } from "../../../core/i18n/lang";
import { type BalanceItem, widestText } from "./balances-view";

type Amount = BalanceItem["row"]["free"];
export type Texts = Record<"free" | "locked" | "price" | "usd", (item: BalanceItem) => string>;

/** How each number column writes a row. */
export function textsOf(lang: Lang, none: string): Texts {
  const short = (value: Amount) => formatTokenShort(lang, value.raw, value.decimals);
  return {
    free: ({ row }) => short(row.free),
    locked: ({ row }) => short(row.locked),
    price: ({ row }) =>
      row.price ? formatPriceRaw(lang, row.price.raw, row.price.decimals) : none,
    usd: ({ row }) => (row.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : none),
  };
}

/** The widest text of a column over every row (`widestText`). */
export function widest(items: BalanceItem[], text: (item: BalanceItem) => string): string {
  return widestText(items.map(text));
}

/** Whether the fonts of the page are loaded: the room of a column is measured in them. */
export function useFontsLoaded(): boolean {
  const fonts = typeof document === "undefined" ? undefined : document.fonts;
  const [loaded, setLoaded] = useState(fonts === undefined || fonts.status === "loaded");
  useEffect(() => {
    let alive = true;
    void fonts?.ready.then(() => {
      if (alive) setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [fonts]);
  return loaded;
}
