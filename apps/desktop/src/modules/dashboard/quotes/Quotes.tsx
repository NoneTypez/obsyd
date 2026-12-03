import { useId } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { AssetQuote } from "../../../core/portfolio-service";
import { Logo, Monogram } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { ErrorState } from "../../../ui/ErrorState";
import { Skeletons } from "../../../ui/Skeleton";
import shared from "../Dashboard.module.css";
import type { Read } from "../latest-read";
import table from "../top/Top.module.css";
import { quoteRow } from "./quotes-view";

const SKELETON = ["100%", "100%", "100%", "100%", "100%", "100%"];

/** «Quotes» (DB-01, D7): the price and the change of 24 hours of the assets the core prices (at most eight, Q63). */
export function Quotes(props: { quotes: Read<AssetQuote[]>; onRetry: () => void }) {
  const { t, lang } = useT();
  const caption = useId();
  if (props.quotes.kind === "loading") return <Skeletons widths={SKELETON} />;
  if (props.quotes.kind === "error") {
    return (
      <ErrorState
        title={t("dash.error.title")}
        text={t("dash.error.text")}
        onRetry={props.onRetry}
      />
    );
  }
  return (
    <table className={cls(table.tbl)} aria-labelledby={caption}>
      <thead>
        <tr>
          <th id={caption}>{t("dash.quotes.col.asset")}</th>
          <th className={cls(table.right)}>{t("dash.quotes.col.price")}</th>
          <th className={cls(table.right)}>{t("dash.quotes.col.change")}</th>
        </tr>
      </thead>
      <tbody>
        {props.quotes.value.map((quote) => {
          const row = quoteRow(quote, lang);
          return (
            <tr key={row.asset}>
              <td className={cls(table.name)}>
                <span className={cls(table.cell)}>
                  {row.logo ? <Logo name={row.logo} /> : <Monogram text={row.asset} />}
                  <span className={cls(table.cellText)}>
                    <span className={cls(table.ellipsis)}>{row.asset}</span>
                  </span>
                </span>
              </td>
              <td className={cls(table.right)}>{row.price}</td>
              <td className={cls(table.right, shared[row.tone])}>{row.change ?? t("lg.none")}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
