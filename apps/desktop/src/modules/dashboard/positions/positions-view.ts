import type { UsdAmount } from "../../../core/bindings";
import { formatDecimalText, formatUsdRaw } from "../../../core/format";
import type { Lang } from "../../../core/i18n/lang";

/** A result with its sign in whole dollars (prototype: `−` or `+` before the amount). */
export function signedUsd(lang: Lang, usd: UsdAmount): { text: string; negative: boolean } {
  const negative = usd.raw.startsWith("-");
  const amount = formatUsdRaw(lang, negative ? usd.raw.slice(1) : usd.raw, usd.decimals);
  return { text: `${negative ? "−" : "+"}${amount}`, negative };
}

/** A price as the prototype's `pnum`: whole without decimals, otherwise two; read exactly from the text. */
export function plainNumber(lang: Lang, text: string): string {
  return formatDecimalText(lang, text);
}
