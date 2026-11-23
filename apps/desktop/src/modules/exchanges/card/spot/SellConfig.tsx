import { formatNumber, formatTokenShort } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import { cls } from "../../../../ui/cls";
import { FilterMenu } from "../../../../ui/FilterMenu";
import { Icon } from "../../../../ui/Icon";
import cardStyles from "../Card.module.css";
import { AssetCell, SaleTable } from "./SellTables";
import styles from "./Spot.module.css";
import type { SellItem } from "./sell-state";

/** «All / Part» of one asset: a small choice, as the reference's select in the row. */
function Mode(props: { item: SellItem; onChange: (mode: SellItem["mode"]) => void }) {
  const { t } = useT();
  const label = t(props.item.mode === "all" ? "ex.sell.mode.all" : "ex.sell.mode.part");
  const trigger = (
    <button
      type="button"
      className={cls(cardStyles.choice, styles.mode)}
      aria-label={t("ex.sell.mode")}
    >
      <span className={cls(cardStyles.ellipsis)}>{label}</span>
      <Icon name="chevron-down" size="sm" />
    </button>
  );
  const options = [
    { value: "all", label: t("ex.sell.mode.all"), lead: null },
    { value: "part", label: t("ex.sell.mode.part"), lead: null },
  ];
  return (
    <FilterMenu
      trigger={trigger}
      value={props.item.mode}
      options={options}
      onChange={(mode) => props.onChange(mode === "part" ? "part" : "all")}
    />
  );
}

/** «Sell selected tokens»: per asset its accounts, all or a part, and the quantity (typed for a part). */
export function SellConfig(props: { items: SellItem[]; onItems: (items: SellItem[]) => void }) {
  const { t, lang } = useT();
  const set = (asset: string, change: Partial<SellItem>) =>
    props.onItems(
      props.items.map((item) => (item.asset === asset ? { ...item, ...change } : item)),
    );
  const heads = [
    { text: t("ex.bal.col.asset") },
    { text: t("ex.spot.col.accounts"), end: true },
    { text: t("ex.sell.mode") },
    { text: t("ex.sell.qty"), end: true },
  ];
  return (
    <SaleTable heads={heads}>
      {props.items.map((item) => (
        <tr key={item.asset}>
          <td>
            <AssetCell asset={item.asset} />
          </td>
          <td className={cls(styles.end, styles.muted)}>{formatNumber(lang, item.accounts)}</td>
          <td className={cls(styles.wide)}>
            <Mode item={item} onChange={(mode) => set(item.asset, { mode })} />
          </td>
          <td className={cls(styles.end, styles.mono)}>
            {item.mode === "part" ? (
              <input
                className={cls(styles.qty)}
                inputMode="decimal"
                aria-label={`${t("ex.sell.qty")} ${item.asset}`}
                value={item.quantity}
                onChange={(event) => set(item.asset, { quantity: event.target.value })}
              />
            ) : (
              formatTokenShort(lang, item.amount.raw, item.amount.decimals)
            )}
          </td>
        </tr>
      ))}
    </SaleTable>
  );
}
