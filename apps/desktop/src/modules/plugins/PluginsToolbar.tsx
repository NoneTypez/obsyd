import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { Tabs } from "../../ui/Tabs";
import styles from "./Plugins.module.css";
import type { PluginsTab, StatusFilter } from "./plugins-view";

const TABS: PluginsTab[] = ["plugins", "adapters"];
const FILTERS: StatusFilter[] = ["all", "on", "off"];

/** The search and the status filter of the plugins tab (prototype `.pr__search`, `.seg`). */
export function PluginTools(props: {
  query: string;
  onQuery: (query: string) => void;
  filter: StatusFilter;
  onFilter: (filter: StatusFilter) => void;
}) {
  const { t } = useT();
  const options = FILTERS.map((value) => ({ value, label: t(`pl.filter.${value}`) }));
  return (
    <div className={cls(styles.tools)}>
      <SearchField label={t("pl.search")} value={props.query} onChange={props.onQuery} />
      <Segmented
        label={t("pl.filter.label")}
        value={props.filter}
        options={options}
        onChange={props.onFilter}
      />
    </div>
  );
}

/**
 * The two tabs of the card, each with the number of its rows (prototype `.pl__bar`); the end of the row holds the
 * tools of the plugins tab. The body of the open tab is the panel.
 */
export function PluginTabs(props: {
  tab: PluginsTab;
  /** The rows of each tab; none until the list is read. */
  counts: Record<PluginsTab, number> | undefined;
  onTab: (tab: PluginsTab) => void;
  tools: ReactNode;
  children: ReactNode;
}) {
  const { t } = useT();
  const tabs = TABS.map((value) => ({
    value,
    label: (
      <>
        {t(`pl.tab.${value}`)}
        {props.counts ? (
          <>
            {" "}
            <span className={cls(styles.count)}>{props.counts[value]}</span>
          </>
        ) : null}
      </>
    ),
    content: value === props.tab ? props.children : null,
  }));
  return (
    <div className={cls(styles.tabs)}>
      <Tabs
        label={t("shell.nav.plugins")}
        tabs={tabs}
        value={props.tab}
        onValueChange={(value) => props.onTab(value === "adapters" ? "adapters" : "plugins")}
        className={styles.root}
        panelClassName={styles.panel}
      />
      {props.tools}
    </div>
  );
}
