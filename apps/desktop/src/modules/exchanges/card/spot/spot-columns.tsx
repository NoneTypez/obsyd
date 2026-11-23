import { useMemo } from "react";
import { formatNumber, formatTokenAmount } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import { usdSortKey } from "../../../../core/money";
import type { SpotRow } from "../../../../core/spot-service";
import { Logo, Monogram } from "../../../../ui/brand/Logo";
import { cls } from "../../../../ui/cls";
import type { TableColumn } from "../../../../ui/table/types";
import { useFontsLoaded } from "../balance-texts";
import { amountSortKey, assetLogo } from "../balances-view";
import styles from "../Card.module.css";
import { spotTexts, widestOf } from "./spot-view";

function Room(props: { text: string; room: string; muted?: boolean; title?: string }) {
  const style = cls(styles.room, props.muted && styles.muted);
  return (
    <span className={style} data-room={props.room} title={props.title}>
      {props.text}
    </span>
  );
}

/** The columns of the spot tab (EX-10): asset, amount, accounts, price, balance; sorted by `sym`, `amount`,
 * `accounts` and `usd` as the reference names them. Amounts are shortened, the exact one is the cell's title. */
export function useSpotColumns(rows: SpotRow[]): TableColumn<SpotRow>[] {
  const { t, lang } = useT();
  const fonts = useFontsLoaded();
  return useMemo(() => {
    void fonts;
    const texts = spotTexts(lang, t("lg.none"));
    const room = {
      amount: widestOf(rows, texts.amount),
      price: widestOf(rows, texts.price),
      usd: widestOf(rows, texts.usd),
      asset: widestOf(rows, (row) => row.asset),
    };
    const exact = (row: SpotRow) => formatTokenAmount(lang, row.amount.raw, row.amount.decimals);
    const asset = (row: SpotRow) => {
      const logo = assetLogo(row.asset);
      return (
        <span className={cls(styles.cell, styles.asset)}>
          {logo ? <Logo name={logo} /> : <Monogram text={row.asset} />}
          <span className={cls(styles.room, styles.roomStart)} data-room={room.asset}>
            {row.asset}
          </span>
        </span>
      );
    };
    return [
      {
        id: "sym",
        header: t("ex.bal.col.asset"),
        cell: asset,
        sort: { kind: "text", value: (r) => r.asset },
      },
      {
        id: "amount",
        header: t("ex.spot.col.amount"),
        cell: (r) => <Room text={texts.amount(r)} room={room.amount} title={exact(r)} />,
        sort: { kind: "bigint", value: (r) => amountSortKey(r.amount) },
        align: "end",
      },
      {
        id: "accounts",
        header: t("ex.spot.col.accounts"),
        cell: (r) => <span className={cls(styles.muted)}>{formatNumber(lang, r.accounts)}</span>,
        sort: { kind: "number", value: (r) => r.accounts },
        align: "end",
      },
      {
        id: "price",
        header: t("ex.bal.col.price"),
        cell: (r) => <Room text={texts.price(r)} room={room.price} muted />,
        align: "end",
      },
      {
        id: "usd",
        header: t("ex.col.balance"),
        cell: (r) => <Room text={texts.usd(r)} room={room.usd} />,
        sort: { kind: "bigint", value: (r) => usdSortKey(r.usd) },
        align: "end",
      },
    ];
  }, [t, lang, rows, fonts]);
}
