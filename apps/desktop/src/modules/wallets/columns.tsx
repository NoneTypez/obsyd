import { useMemo } from "react";
import { formatTime, formatUsdRaw } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { usdSortKey } from "../../core/money";
import type { WalletRow } from "../../core/wallets-service";
import { Button } from "../../ui/Button";
import { chainOf } from "../../ui/brand/chains";
import { Logo } from "../../ui/brand/Logo";
import { cls } from "../../ui/cls";
import { Pill } from "../../ui/Pill";
import type { TableColumn } from "../../ui/table/types";
import styles from "./Wallets.module.css";
import { shortAddress } from "./wallets-view";

/** The whole address goes to the clipboard; the list shows it shortened. */
export function copyAddress(row: WalletRow) {
  void navigator.clipboard?.writeText(row.address);
}

function NetworkCell(props: { chain: string }) {
  const chain = chainOf(props.chain);
  return (
    <span className={cls(styles.cell)}>
      {chain.logo ? <Logo name={chain.logo} /> : null}
      <span>{chain.label}</span>
    </span>
  );
}

function AddressCell(props: { row: WalletRow; copyLabel: string }) {
  return (
    <span className={cls(styles.cell, styles.address)}>
      <span>{shortAddress(props.row.address)}</span>
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="copy"
        aria-label={props.copyLabel}
        onClick={() => copyAddress(props.row)}
      />
    </span>
  );
}

/** Opens the panel of a wallet; `from` is the button that the focus returns to. */
export type OpenWallet = (row: WalletRow, from: HTMLElement) => void;

/** The label opens the panel of the wallet (W02); the focus comes back here when the panel closes. */
function LabelCell(props: { row: WalletRow; none: string; onOpen: OpenWallet }) {
  return (
    <button
      type="button"
      className={cls(styles.rowlink)}
      onClick={(event) => props.onOpen(props.row, event.currentTarget)}
    >
      <span className={cls(styles.label)}>{props.row.label || props.none}</span>
    </button>
  );
}

/** The columns of the wallets table (WL-01): network, label, address, profile or pool, value, updated. */
export function useWalletColumns(onOpen: OpenWallet): TableColumn<WalletRow>[] {
  const { t, lang } = useT();
  return useMemo(() => {
    const none = t("lg.none");
    return [
      {
        id: "network",
        header: t("wl.col.network"),
        cell: (row) => <NetworkCell chain={row.chain} />,
      },
      {
        id: "label",
        header: t("wl.col.label"),
        cell: (row) => <LabelCell row={row} none={none} onOpen={onOpen} />,
        sort: { kind: "text", value: (row) => row.label },
        title: (row) => row.label,
        grow: true,
      },
      {
        id: "address",
        header: t("wl.col.address"),
        cell: (row) => <AddressCell row={row} copyLabel={t("wl.menu.copy")} />,
      },
      {
        id: "profile",
        header: t("wl.col.profile"),
        cell: (row) => row.profile ?? <Pill>{t("wl.pool")}</Pill>,
        title: (row) => row.profile ?? "",
      },
      {
        id: "value",
        header: t("wl.col.value"),
        cell: (row) => (row.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : none),
        sort: { kind: "bigint", value: (row) => usdSortKey(row.usd) },
        align: "end",
      },
      {
        id: "updated",
        header: t("wl.col.updated"),
        cell: (row) => (
          <span className={cls(styles.muted)}>
            {row.updatedAt ? formatTime(lang, row.updatedAt) : none}
          </span>
        ),
        sort: {
          kind: "number",
          value: (row) => (row.updatedAt ? Date.parse(row.updatedAt) : null),
        },
      },
    ];
  }, [t, lang, onOpen]);
}
