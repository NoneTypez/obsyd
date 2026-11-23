import { useMemo } from "react";
import type { DepositRow } from "../../../../core/deposits-service";
import { useT } from "../../../../core/i18n/I18nProvider";
import { Button } from "../../../../ui/Button";
import { chainOf } from "../../../../ui/brand/chains";
import { Logo } from "../../../../ui/brand/Logo";
import { cls } from "../../../../ui/cls";
import { Pill } from "../../../../ui/Pill";
import type { TableColumn } from "../../../../ui/table/types";
import styles from "./Addresses.module.css";
import { walletName } from "./addresses-view";

/** The whole address goes to the clipboard. */
export function copyDeposit(row: DepositRow) {
  if (row.address) void navigator.clipboard?.writeText(row.address);
}

function WalletCell(props: { row: DepositRow }) {
  const chain = chainOf(props.row.chain);
  return (
    <span className={cls(styles.cell)}>
      {chain.logo ? <Logo name={chain.logo} /> : null}
      <span className={cls(styles.ellipsis)}>{walletName(props.row)}</span>
    </span>
  );
}

function AddressCell(props: { row: DepositRow; copy: string; none: string }) {
  const { row } = props;
  if (row.address === null) return <span className={cls(styles.muted)}>{props.none}</span>;
  return (
    <span className={cls(styles.cell, styles.mono)}>
      <span className={cls(styles.ellipsis)} title={row.address}>
        {row.address}
      </span>
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="copy"
        aria-label={props.copy}
        onClick={() => copyDeposit(row)}
      />
    </span>
  );
}

/** Wallet (sortable), exchange account, deposit address, memo, source; the widths of the reference. */
export function useAddressColumns(): TableColumn<DepositRow>[] {
  const { t } = useT();
  return useMemo(() => {
    const none = t("lg.none");
    return [
      {
        id: "wallet",
        header: t("ex.addr.col.wallet"),
        cell: (row) => <WalletCell row={row} />,
        sort: { kind: "text", value: walletName },
      },
      {
        id: "account",
        header: t("ex.addr.col.account"),
        cell: (row) => <span className={cls(styles.ellipsis)}>{row.account}</span>,
        width: "22%",
      },
      {
        id: "address",
        header: t("ex.addr.col.address"),
        cell: (row) => <AddressCell row={row} copy={t("wl.menu.copy")} none={none} />,
        width: "26%",
      },
      {
        id: "memo",
        header: t("ex.addr.col.memo"),
        cell: (row) => (
          <span className={cls(styles.ellipsis, styles.mono)}>{row.memo ?? none}</span>
        ),
        width: "14%",
      },
      {
        id: "source",
        header: t("ex.addr.col.source"),
        cell: (row) =>
          row.source ? (
            <Pill>{t(`ex.src.${row.source}`)}</Pill>
          ) : (
            <Pill kind="stopped" icon="alert">
              {t("ex.addr.missing")}
            </Pill>
          ),
        width: "10%",
      },
    ];
  }, [t]);
}
