import type { ReactNode } from "react";
import {
  formatPriceRaw,
  formatTokenAmount,
  formatTokenShort,
  formatUsdRaw,
} from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { PanelToken } from "../../../core/wallets-service";
import { Logo } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import styles from "./Panel.module.css";
import { assetLabel, sortTokens, spansNetworks, tokenMark } from "./panel-view";

/** The logo of the asset, or the tile with its first letters (the prototype `tokenLogo`). */
export function TokenMark(props: { asset: string }) {
  const mark = tokenMark(props.asset);
  if ("logo" in mark) return <Logo name={mark.logo} />;
  return (
    <span className={cls(styles.mono)} aria-hidden="true">
      {mark.letters}
    </span>
  );
}

/** The exact amount in the tooltip; the cell shows it short, as the reference does. */
export function Amount(props: { raw: string; decimals: number }) {
  const { lang } = useT();
  return (
    <span title={formatTokenAmount(lang, props.raw, props.decimals)}>
      {formatTokenShort(lang, props.raw, props.decimals)}
    </span>
  );
}

/** The tokens tab (WL-02): asset, amount, price and value, the most valuable first; `menu` ends the asset cell. */
export function TokensTable(props: {
  tokens: PanelToken[];
  menu?: (row: PanelToken) => ReactNode;
}) {
  const { t, lang } = useT();
  const none = t("lg.none");
  const withNetwork = spansNetworks(props.tokens);
  return (
    <table className={cls(styles.table)} aria-label={t("wl.panel.tokens")}>
      <thead>
        <tr>
          <th>{t("wl.panel.asset")}</th>
          <th className={cls(styles.right)}>{t("wl.panel.amount")}</th>
          <th className={cls(styles.right)}>{t("wl.panel.price")}</th>
          <th className={cls(styles.right)}>{t("wl.col.value")}</th>
        </tr>
      </thead>
      <tbody>
        {sortTokens(props.tokens).map((row) => (
          <tr key={`${row.network} ${row.asset}`}>
            <td>
              <span className={cls(styles.cell)}>
                <TokenMark asset={row.asset} />
                <span>{assetLabel(row, withNetwork)}</span>
                {props.menu?.(row)}
              </span>
            </td>
            <td className={cls(styles.right)}>
              <Amount raw={row.amount.raw} decimals={row.amount.decimals} />
            </td>
            <td className={cls(styles.right, styles.muted)}>
              {row.price ? formatPriceRaw(lang, row.price.raw, row.price.decimals) : none}
            </td>
            <td className={cls(styles.right)}>
              {row.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : none}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
