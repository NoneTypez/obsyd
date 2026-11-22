import { useMemo } from "react";
import {
  formatPriceRaw,
  formatTokenAmount,
  formatTokenShort,
  formatUsdRaw,
} from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { usdSortKey } from "../../../core/money";
import { Logo, Monogram } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { Table } from "../../../ui/table/Table";
import type { TableColumn } from "../../../ui/table/types";
import { amountSortKey, assetLogo, type BalanceItem } from "./balances-view";
import styles from "./Card.module.css";

const DEFAULT_SORT = { id: "usd", desc: true };

function Asset(props: { asset: string }) {
  const logo = assetLogo(props.asset);
  return (
    <span className={cls(styles.cell, styles.asset)}>
      {logo ? <Logo name={logo} /> : <Monogram text={props.asset} />}
      <span>{props.asset}</span>
    </span>
  );
}

type Lang = ReturnType<typeof useT>["lang"];
type Amount = BalanceItem["row"]["free"];
type Texts = Record<"free" | "locked" | "price" | "usd", (item: BalanceItem) => string>;

/** How each number column writes a row. */
function textsOf(lang: Lang, none: string): Texts {
  const short = (value: Amount) => formatTokenShort(lang, value.raw, value.decimals);
  return {
    free: ({ row }) => short(row.free),
    locked: ({ row }) => short(row.locked),
    price: ({ row }) =>
      row.price ? formatPriceRaw(lang, row.price.raw, row.price.decimals) : none,
    usd: ({ row }) => (row.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : none),
  };
}

/** The longest text of a column over every row: the table draws a window of rows, the reference sizes its columns
 * by all of them (as P01). */
function widest(items: BalanceItem[], text: (item: BalanceItem) => string): string {
  return items.map(text).reduce((wide, next) => (next.length > wide.length ? next : wide), "");
}

/** A number with room kept for the widest of its column (an invisible copy that is not text of the page). */
function Room(props: { text: string; room: string; muted?: boolean; title?: string }) {
  return (
    <span
      className={cls(styles.room, props.muted && styles.muted)}
      data-room={props.room}
      title={props.title}
    >
      {props.text}
    </span>
  );
}

/** The columns of the balances tab (EX-03): asset, free, in orders, price, balance; sorted by `sym`, `free` and
 * `usd` as the reference names them. Amounts are shortened, the exact one is the cell's title. */
function useBalanceColumns(items: BalanceItem[]): TableColumn<BalanceItem>[] {
  const { t, lang } = useT();
  return useMemo(() => {
    const texts = textsOf(lang, t("lg.none"));
    const room = {
      free: widest(items, texts.free),
      locked: widest(items, texts.locked),
      price: widest(items, texts.price),
    };
    const amount = (item: BalanceItem, key: "free" | "locked") => (
      <Room
        text={texts[key](item)}
        room={room[key]}
        muted={key === "locked"}
        title={formatTokenAmount(lang, item.row[key].raw, item.row[key].decimals)}
      />
    );
    return [
      {
        id: "sym",
        header: t("ex.bal.col.asset"),
        cell: (item) => <Asset asset={item.row.asset} />,
        sort: { kind: "text", value: (item) => item.row.asset },
      },
      {
        id: "free",
        header: t("ex.bal.col.free"),
        cell: (item) => amount(item, "free"),
        sort: { kind: "bigint", value: (item) => amountSortKey(item.row.free) },
        align: "end",
      },
      {
        id: "locked",
        header: t("ex.bal.col.locked"),
        cell: (item) => amount(item, "locked"),
        align: "end",
      },
      {
        id: "price",
        header: t("ex.bal.col.price"),
        cell: (item) => <Room text={texts.price(item)} room={room.price} muted />,
        align: "end",
      },
      {
        id: "usd",
        header: t("ex.col.balance"),
        cell: texts.usd,
        sort: { kind: "bigint", value: (item) => usdSortKey(item.row.usd) },
        align: "end",
      },
    ];
  }, [t, lang, items]);
}

/** The assets of one account: the largest value first unless the reference sorts by another column. */
export function BalancesTable(props: {
  items: BalanceItem[];
  sort?: { id: string; desc: boolean } | undefined;
}) {
  const { t } = useT();
  const columns = useBalanceColumns(props.items);
  return (
    <Table
      aria-label={t("ex.tab.balances")}
      columns={columns}
      rows={props.items}
      getRowId={(item) => item.id}
      initialSort={props.sort ?? DEFAULT_SORT}
      labels={{
        selectAll: "",
        row: () => "",
        menu: t("common.button.more"),
        selection: t("common.selection"),
        selected: () => "",
      }}
    />
  );
}
