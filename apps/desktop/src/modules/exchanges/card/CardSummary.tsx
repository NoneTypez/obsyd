import { formatNumber, formatTime, formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import { Status } from "../ExchangeStatus";
import styles from "./Card.module.css";
import type { CardSummary as Summary } from "./use-exchange-card";

/** The head of the card (EX-03): status, balance, accounts, wallets with an own address, last update. The balance
 * and the time read «—» until exchange balances are read (E04). */
export function CardSummary(props: { summary: Summary | null }) {
  const { t, lang } = useT();
  const none = t("lg.none");
  const row = props.summary?.row;
  const total = props.summary?.walletCount ?? 0;
  return (
    <div className={cls(styles.sum)}>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("ex.col.status")}</span>
        <span>{row ? <Status status={row.status} /> : none}</span>
      </div>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("ex.col.balance")}</span>
        <strong className={cls(styles.big)}>
          {row?.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : none}
        </strong>
      </div>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("ex.col.accounts")}</span>
        <strong>{row ? formatNumber(lang, row.accounts) : none}</strong>
      </div>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("ex.col.coverage")}</span>
        <strong>
          {row
            ? t("ex.coverage", {
                done: formatNumber(lang, row.withAddress),
                total: formatNumber(lang, total),
              })
            : none}
        </strong>
      </div>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("ex.col.updated")}</span>
        <strong>{row?.updatedAt ? formatTime(lang, row.updatedAt) : none}</strong>
      </div>
    </div>
  );
}
