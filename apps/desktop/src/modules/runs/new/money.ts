import { formatUsdRaw } from "../../../core/format";
import type { Lang } from "../../../core/i18n/lang";

/** A spend typed as plain decimal text (`800`, `250.5`) in dollars, whole when whole: `$800`, `$250.5`. */
export function usdText(lang: Lang, plain: string): string {
  const [whole = "0", fraction = ""] = plain.split(".");
  return formatUsdRaw(lang, `${whole}${fraction}`, fraction.length, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}
