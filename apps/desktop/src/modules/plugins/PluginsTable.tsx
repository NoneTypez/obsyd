import { formatDate } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { PluginRow } from "../../core/plugins-service";
import { cls } from "../../ui/cls";
import { Pill } from "../../ui/Pill";
import { HashCell, MenuCell, NameCell, type RowActions, SwitchCell } from "./PluginCells";
import styles from "./Plugins.module.css";
import type { PluginsTab } from "./plugins-view";

// The widths of the reference columns (prototype plugins.js `cols`): the last one is the «⋯» button.
const WIDTHS: Record<PluginsTab, string[]> = {
  plugins: ["38%", "11%", "13%", "14%", "16%"],
  adapters: ["34%", "10%", "13%", "20%", "16%"],
};
const HEADERS: Record<PluginsTab, string[]> = {
  plugins: ["pl.col.plugin", "pl.col.version", "pl.col.hash", "pl.col.used", "pl.col.enabled"],
  adapters: ["pl.col.adapter", "pl.col.version", "pl.col.hash", "pl.col.test", "pl.col.enabled"],
};

function Fourth(props: { row: PluginRow }) {
  const { t, plural, lang } = useT();
  const { row } = props;
  if (row.kind === "adapter") {
    if (!row.testedAt) return <span className={cls(styles.muted)}>{t("lg.none")}</span>;
    return (
      <Pill kind="done">{t("pl.ad.test.passed", { date: formatDate(lang, row.testedAt) })}</Pill>
    );
  }
  const used = row.usedIn > 0 ? plural("pl.used.count", row.usedIn) : t("pl.used.none");
  return (
    <span className={cls(styles.ellipsis, row.usedIn > 0 ? undefined : styles.muted)}>{used}</span>
  );
}

/** The plugins or the adapters of a tab: a plain table as the reference draws it (every row, fixed widths). */
export function PluginsTable(props: { tab: PluginsTab; rows: PluginRow[]; actions: RowActions }) {
  const { t } = useT();
  return (
    <table className={cls(styles.table)} aria-label={t(`pl.tab.${props.tab}`)}>
      <colgroup>
        {WIDTHS[props.tab].map((width, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the columns are fixed, their place is their identity
          <col key={index} style={{ width }} />
        ))}
        <col className={cls(styles.menuCol)} />
      </colgroup>
      <thead>
        <tr>
          {HEADERS[props.tab].map((key) => (
            <th key={key}>{t(key)}</th>
          ))}
          <th aria-label={t("common.button.more")} />
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <tr key={row.id} data-id={row.id}>
            <td>
              <NameCell row={row} onOpen={props.actions.onOpen} />
            </td>
            <td>
              {/* An adapter's version is inline as the reference draws it (`.mono` without `.ellipsis`). */}
              <span className={cls(styles.mono, row.kind === "task" && styles.ellipsis)}>
                v{row.version}
              </span>
            </td>
            <td>
              <HashCell hash={row.hash} />
            </td>
            <td>
              <Fourth row={row} />
            </td>
            <td>
              <SwitchCell row={row} actions={props.actions} />
            </td>
            <td className={cls(styles.end)}>
              <MenuCell row={row} actions={props.actions} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
