import { useMemo } from "react";
import type { AccountRow } from "../../../core/exchanges-service";
import { formatNumber, formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { usdSortKey } from "../../../core/money";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import type { TableColumn } from "../../../ui/table/types";
import { cellRights } from "./accounts-view";
import styles from "./Card.module.css";

function Label(props: { row: AccountRow }) {
  const { t } = useT();
  const { row } = props;
  return (
    <span className={cls(styles.cell)}>
      <span className={cls(styles.ellipsis)}>{row.label}</span>
      {row.kind === "main" ? (
        <Pill kind="run" icon={null}>
          {t("ex.kind.main")}
        </Pill>
      ) : (
        <Pill>{t("ex.kind.sub")}</Pill>
      )}
    </span>
  );
}

/** The allowed rights as pills; the button opens «Rights of …» with every right (`perm-info`). */
function Rights(props: { row: AccountRow; onOpen: (row: AccountRow) => void }) {
  const { t } = useT();
  const { row } = props;
  return (
    <span className={cls(styles.rights)}>
      <Button
        kind="ghost"
        size="sm"
        aria-haspopup="dialog"
        aria-label={t("ex.acc.rights.open", { label: row.label })}
        onClick={() => props.onOpen(row)}
      >
        <span className={cls(styles.pills)}>
          {cellRights(row.rights).map(({ right, caution }) =>
            caution ? (
              <Pill key={right} kind="stopped" icon="alert">
                {t(`ex.right.${right}`)}
              </Pill>
            ) : (
              <Pill key={right}>{t(`ex.right.${right}`)}</Pill>
            ),
          )}
        </span>
      </Button>
    </span>
  );
}

/** The columns of the accounts tab (EX-03): account, UID, key rights, wallets, balance. */
export function useAccountColumns(onRights: (row: AccountRow) => void): TableColumn<AccountRow>[] {
  const { t, lang } = useT();
  return useMemo(() => {
    const none = t("lg.none");
    return [
      {
        id: "label",
        header: t("ex.acc.col.account"),
        cell: (row) => <Label row={row} />,
        sort: { kind: "text", value: (row) => row.label },
      },
      {
        id: "uid",
        header: t("ex.acc.col.uid"),
        cell: (row) => <span className={cls(styles.uid)}>{row.uid ?? none}</span>,
      },
      {
        id: "rights",
        header: t("ex.acc.col.rights"),
        cell: (row) => <Rights row={row} onOpen={onRights} />,
      },
      {
        id: "wallets",
        header: t("ex.acc.col.wallets"),
        cell: (row) => formatNumber(lang, row.wallets),
        sort: { kind: "number", value: (row) => row.wallets },
        align: "end",
      },
      {
        id: "usd",
        header: t("ex.col.balance"),
        cell: (row) => (row.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : none),
        sort: { kind: "bigint", value: (row) => usdSortKey(row.usd) },
        align: "end",
      },
    ];
  }, [t, lang, onRights]);
}
