import type { ReactNode } from "react";
import type { BatchOpError, BatchPreview } from "../../../core/batch-service";
import { formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import { shownAmount } from "../../../ui/transfer/transfer-state";
import { shortAddress } from "../wallets-view";
import styles from "./Batch.module.css";
import { ERROR_KEYS } from "./batch-view";

/** The precision of the token the reference shows (txdata.js `DECIMALS`: ETH and BTC 8, the rest 6). */
const decimalsOf = (asset: string) => (asset === "ETH" || asset === "BTC" ? 8 : 6);

/**
 * The operations of a batch: from, to (shortened, the whole address on hover), the amount and its value, the gas
 * (a deposit) or the network fee (a withdrawal), and a status per row when `status` gives one.
 */
export function OpsTable(props: {
  preview: BatchPreview;
  status?: (walletId: string, index: number) => ReactNode;
}) {
  const { t, lang } = useT();
  const { preview } = props;
  const usd = (amount: { raw: string; decimals: number }) =>
    formatUsdRaw(lang, amount.raw, amount.decimals, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const decimals = decimalsOf(preview.asset);
  return (
    <table className={cls(styles.table)} aria-label={t("wl.batch.title")}>
      <thead>
        <tr>
          <th>{t("wl.batch.col.from")}</th>
          <th>{t("wl.batch.col.to")}</th>
          <th className={cls(styles.right)}>{t("wl.batch.col.amount")}</th>
          <th className={cls(styles.right)}>
            {t(preview.direction === "withdraw" ? "wl.send.fee" : "wl.batch.col.gas")}
          </th>
          {props.status ? <th>{t("wl.batch.col.status")}</th> : null}
        </tr>
      </thead>
      <tbody>
        {preview.ops.map((op, index) => (
          <tr key={op.walletId}>
            <td>{op.from}</td>
            <td className={cls(styles.address)} title={op.to}>
              {shortAddress(op.to)}
            </td>
            <td className={cls(styles.right)}>
              {shownAmount(lang, op.amount, decimals)} {preview.asset}{" "}
              <span className={cls(styles.usd)}>{usd(op.usd)}</span>
            </td>
            <td className={cls(styles.right, styles.muted)}>{usd(op.feeUsd)}</td>
            {props.status ? <td>{props.status(op.walletId, index)}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** «Failed» and why. */
export function FailedPill(props: { error: BatchOpError | null; asset: string }) {
  const { t } = useT();
  return (
    <>
      <Pill kind="failed" icon="alert">
        {t("wl.q.failed")}
      </Pill>
      {props.error ? (
        <>
          {" "}
          <span className={cls(styles.error)}>
            {t(ERROR_KEYS[props.error], { token: props.asset })}
          </span>
        </>
      ) : null}
    </>
  );
}
