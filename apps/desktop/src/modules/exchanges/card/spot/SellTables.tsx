import type { ReactNode } from "react";
import { formatNumber, formatTokenShort } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { SalePreview, SaleStatus } from "../../../../core/spot-service";
import { Logo, Monogram } from "../../../../ui/brand/Logo";
import { cls } from "../../../../ui/cls";
import type { IconName } from "../../../../ui/Icon";
import { Pill, type PillKind } from "../../../../ui/Pill";
import { assetLogo } from "../balances-view";
import { usdText } from "./order-state";
import styles from "./Spot.module.css";

export function AssetCell(props: { asset: string }) {
  const logo = assetLogo(props.asset);
  return (
    <span className={cls(styles.cell)}>
      {logo ? <Logo name={logo} /> : <Monogram text={props.asset} />}
      <span>{props.asset}</span>
    </span>
  );
}

/** A table of a sale dialog (prototype `.tbl--rows`): headers, then a row per asset. */
export function SaleTable(props: {
  heads: { text: string; end?: boolean }[];
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <table className={cls(styles.table)} aria-label={t("ex.sell.title")}>
      <thead>
        <tr>
          {props.heads.map((head) => (
            <th key={head.text} className={cls(head.end && styles.end)}>
              {head.text}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{props.children}</tbody>
    </table>
  );
}

/** «Review the sale»: per asset its accounts, quantity, price, proceeds and fee; then the skipped assets. */
export function PreviewTable(props: { preview: SalePreview }) {
  const { t, lang } = useT();
  const heads = [
    { text: t("ex.bal.col.asset") },
    { text: t("ex.spot.col.accounts"), end: true },
    { text: t("ex.sell.qty"), end: true },
    { text: t("ex.bal.col.price"), end: true },
    { text: t("ex.sell.proceeds"), end: true },
    { text: t("ex.sell.fee"), end: true },
  ];
  return (
    <>
      <SaleTable heads={heads}>
        {props.preview.rows.map((row) => (
          <tr key={row.asset}>
            <td>
              <AssetCell asset={row.asset} />
            </td>
            <td className={cls(styles.end, styles.muted)}>{formatNumber(lang, row.accounts)}</td>
            <td className={cls(styles.end)}>
              {formatTokenShort(lang, row.quantity.raw, row.quantity.decimals)}
            </td>
            <td className={cls(styles.end, styles.muted)}>{usdText(lang, row.price)}</td>
            <td className={cls(styles.end)}>{usdText(lang, row.proceeds)}</td>
            <td className={cls(styles.end, styles.muted)}>{usdText(lang, row.fee)}</td>
          </tr>
        ))}
      </SaleTable>
      {props.preview.skipped.length > 0 ? (
        <>
          <h2 className={cls(styles.title)}>{t("ex.sell.skipped")}</h2>
          <div className={cls(styles.rejects)}>
            {props.preview.skipped.map((skip) => (
              <div key={skip.asset} className={cls(styles.reject)}>
                <span>{skip.asset}</span>
                <span>{t(`ex.sell.dust.${skip.reason}`)}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}

const PILLS: Record<SaleStatus, { kind?: PillKind; icon: IconName }> = {
  sold: { kind: "done", icon: "check" },
  selling: { kind: "run", icon: "send" },
  queued: { icon: "clock" },
  failed: { kind: "failed", icon: "alert" },
};

const WORDS: Record<SaleStatus, string> = {
  sold: "ex.sell.st.done",
  selling: "ex.sell.st.run",
  queued: "ex.sell.st.queued",
  failed: "ex.sell.st.failed",
};

/** The run: per asset its proceeds and status; a failed one says the exchange rejected it. */
export function RunTable(props: { preview: SalePreview; statuses: Record<string, SaleStatus> }) {
  const { t, lang } = useT();
  const heads = [
    { text: t("ex.bal.col.asset") },
    { text: t("ex.sell.proceeds"), end: true },
    { text: t("wl.batch.col.status") },
  ];
  return (
    <SaleTable heads={heads}>
      {props.preview.rows.map((row) => {
        const status = props.statuses[row.asset] ?? "queued";
        const pill = PILLS[status];
        return (
          <tr key={row.asset}>
            <td>
              <AssetCell asset={row.asset} />
            </td>
            <td className={cls(styles.end)}>{usdText(lang, row.proceeds)}</td>
            <td>
              <Pill {...(pill.kind ? { kind: pill.kind } : {})} icon={pill.icon}>
                {t(WORDS[status])}
              </Pill>
              {status === "failed" ? (
                <span className={cls(styles.muted)}> {t("ex.sell.err")}</span>
              ) : null}
            </td>
          </tr>
        );
      })}
    </SaleTable>
  );
}
