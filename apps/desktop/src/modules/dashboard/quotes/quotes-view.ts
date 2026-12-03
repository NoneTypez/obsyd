import { formatSignedPercent, formatUsdRaw } from "../../../core/format";
import type { Lang } from "../../../core/i18n/lang";
import type { AssetQuote } from "../../../core/portfolio-service";
import { assetLogo } from "../../../ui/brand/assets";
import type { LogoName } from "../../../ui/brand/Logo";

export type Tone = "positive" | "negative" | "muted";

export interface QuoteRow {
  asset: string;
  logo: LogoName | null;
  price: string;
  change: string | null;
  tone: Tone;
}

const CENTS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

/** A row of «Quotes» (prototype `BODY.quotes`): the price with cents, the change of 24 hours with its sign. */
export function quoteRow(quote: AssetQuote, lang: Lang): QuoteRow {
  const bp = quote.change24hBp;
  const tone: Tone = bp === null || bp === 0 ? "muted" : bp < 0 ? "negative" : "positive";
  return {
    asset: quote.asset,
    logo: assetLogo(quote.asset),
    price: formatUsdRaw(lang, quote.price.raw, quote.price.decimals, CENTS),
    change: bp === null ? null : formatSignedPercent(lang, bp / 10_000),
    tone,
  };
}
