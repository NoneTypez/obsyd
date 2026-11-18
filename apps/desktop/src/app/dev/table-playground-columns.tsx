import { useMemo } from "react";
import { formatTime, formatUsd } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { DemoWalletRow } from "../../core/stub/fixtures";
import { cls } from "../../ui/cls";
import type { TableColumn } from "../../ui/table/types";
import styles from "./Kit.module.css";

/** The columns of the wallets table of the reference (`wallets__many`), in the language of the interface. */
export function useWalletColumns(): TableColumn<DemoWalletRow>[] {
  const { t, lang } = useT();
  return useMemo(
    () => [
      {
        id: "network",
        header: t("wl.col.network"),
        cell: (row) => row.network,
        sort: { kind: "text", value: (row) => row.network },
      },
      {
        id: "label",
        header: t("wl.col.label"),
        cell: (row) => <span className={cls(styles.rowLabel)}>{row.label}</span>,
        sort: { kind: "text", value: (row) => row.label },
        grow: true,
        title: (row) => row.label,
      },
      {
        id: "address",
        header: t("wl.col.address"),
        cell: (row) => (
          <span
            className={cls(styles.address)}
          >{`${row.address.slice(0, 6)}…${row.address.slice(-4)}`}</span>
        ),
      },
      {
        id: "profile",
        header: t("wl.col.profile"),
        cell: (row) => row.profile ?? "",
        sort: { kind: "text", value: (row) => row.profile },
        title: (row) => row.profile ?? "",
      },
      {
        id: "value",
        header: t("wl.col.value"),
        cell: (row) => formatUsd(lang, row.valueCents),
        sort: { kind: "bigint", value: (row) => row.valueCents },
        align: "end",
      },
      {
        id: "updated",
        header: t("wl.col.updated"),
        cell: (row) => <span className={cls(styles.muted)}>{formatTime(lang, row.updatedAt)}</span>,
        sort: { kind: "number", value: (row) => row.updatedAt.getTime() },
      },
    ],
    [t, lang],
  );
}
