import { useMemo } from "react";
import type { UsdAmount } from "../../../../core/bindings";
import { formatDate, formatNumber, formatUsdRaw } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { VolumeRow } from "../../../../core/projects-service";
import { cls } from "../../../../ui/cls";
import type { TableColumn } from "../../../../ui/table/types";
import styles from "../Project.module.css";

const CENTS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

/** Whole dollars, or with cents; «—» when nothing is valued. */
export function useUsd() {
  const { t, lang } = useT();
  return (usd: UsdAmount | null | undefined, cents = false) =>
    usd ? formatUsdRaw(lang, usd.raw, usd.decimals, cents ? CENTS : undefined) : t("lg.none");
}

/** Profile, transactions, volume, fees, last activity (prototype `volumeTab`). */
export function useVolumeColumns(): TableColumn<VolumeRow>[] {
  const { t, lang } = useT();
  const usd = useUsd();
  return useMemo(
    () => [
      {
        id: "profile",
        header: t("pj.vol.col.profile"),
        cell: (row) => <span className={cls(styles.ellipsis)}>{row.name}</span>,
      },
      {
        id: "txs",
        header: t("pj.vol.txs"),
        cell: (row) => formatNumber(lang, row.transactions),
        align: "end",
      },
      { id: "volume", header: t("pj.vol.volume"), cell: (row) => usd(row.volume), align: "end" },
      {
        id: "fees",
        header: t("pj.vol.fees"),
        cell: (row) => <span className={cls(styles.muted)}>{usd(row.fees, true)}</span>,
        align: "end",
      },
      {
        id: "last",
        header: t("pj.vol.col.last"),
        cell: (row) => (
          <span className={cls(styles.muted)}>
            {row.last ? formatDate(lang, row.last) : t("lg.none")}
          </span>
        ),
      },
    ],
    [t, lang, usd],
  );
}
