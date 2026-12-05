import { formatDateTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { PanelTx } from "../../../core/wallets-service";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import styles from "./Panel.module.css";
import { assetLabel, spansNetworks } from "./panel-view";
import { Amount } from "./TokensTable";

// A transfer to itself costs the wallet a fee like a sent one; the catalog has no word of its own for it (Q56).
function Direction(props: { direction: PanelTx["direction"] }) {
  const { t } = useT();
  if (props.direction === "in") {
    return (
      <Pill kind="done" icon={null}>
        {t("wl.dir.in")}
      </Pill>
    );
  }
  return <Pill>{t("wl.dir.out")}</Pill>;
}

// `wl.st.*` has no word for a pending transaction; the waiting word of the runs stands in (Q56).
function Status(props: { status: PanelTx["status"] }) {
  const { t } = useT();
  if (props.status === "confirmed") {
    return (
      <Pill kind="done" icon={null}>
        {t("wl.st.ok")}
      </Pill>
    );
  }
  if (props.status === "failed") {
    return (
      <Pill kind="failed" icon={null}>
        {t("wl.st.failed")}
      </Pill>
    );
  }
  return (
    <Pill kind="queued" icon={null}>
      {t("rn.item.queued")}
    </Pill>
  );
}

/** The history tab (WL-02): date, direction, asset, amount, fee and status, newest first (the order of the core). */
export function HistoryTable(props: { history: PanelTx[] }) {
  const { t, lang } = useT();
  const withNetwork = spansNetworks(props.history);
  return (
    <table className={cls(styles.table)} aria-label={t("wl.panel.history")}>
      <thead>
        <tr>
          <th>{t("wl.panel.when")}</th>
          <th>{t("wl.panel.dir")}</th>
          <th>{t("wl.panel.asset")}</th>
          <th className={cls(styles.right)}>{t("wl.panel.amount")}</th>
          <th className={cls(styles.right)}>{t("wl.panel.fee")}</th>
          <th>{t("wl.panel.status")}</th>
        </tr>
      </thead>
      <tbody>
        {props.history.map((row) => (
          <tr key={`${row.network} ${row.hash} ${row.asset} ${row.direction}`}>
            <td className={cls(styles.muted)}>{formatDateTime(lang, row.at)}</td>
            <td>
              <Direction direction={row.direction} />
            </td>
            <td>{assetLabel(row, withNetwork)}</td>
            <td className={cls(styles.right)}>
              <Amount raw={row.amount.raw} decimals={row.amount.decimals} />
            </td>
            <td className={cls(styles.right, styles.muted)}>
              <Amount raw={row.fee?.raw ?? "0"} decimals={row.fee?.decimals ?? 0} />
            </td>
            <td>
              <Status status={row.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
