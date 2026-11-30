import type { ReactNode } from "react";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { LogCounts } from "../../core/log-service";
import { cls } from "../../ui/cls";
import { Icon } from "../../ui/Icon";
import { Tabs } from "../../ui/Tabs";
import styles from "./Log.module.css";
import type { LogTab } from "./use-log-screen";

const TABS: LogTab[] = ["runs", "audit"];

/**
 * The two tabs of the card, each with its number of lines (prototype `.lg__head`), none before the counts are read;
 * at the end of the row on «Runs», the unread errors: a click shows the errors (prototype `group=error`).
 */
export function LogTabs(props: {
  tab: LogTab;
  onTab: (tab: LogTab) => void;
  counts: LogCounts | undefined;
  /** The flag shows only while the tab's lines show. */
  flag: boolean;
  onUnread: () => void;
  children: ReactNode;
}) {
  const { t, plural, lang } = useT();
  const { counts } = props;
  const tabs = TABS.map((value) => ({
    value,
    label: (
      <>
        {t(`lg.tab.${value}`)}
        {counts ? (
          <>
            {" "}
            <span className={cls(styles.count)}>
              {formatNumber(lang, value === "runs" ? counts.events : counts.audit)}
            </span>
          </>
        ) : null}
      </>
    ),
    content: value === props.tab ? props.children : null,
  }));
  const unread = props.tab === "runs" && props.flag ? (counts?.unread ?? 0) : 0;
  return (
    <div className={cls(styles.tabs)}>
      <Tabs
        label={t("lg.tabs.label")}
        tabs={tabs}
        value={props.tab}
        onValueChange={(value) => props.onTab(value === "audit" ? "audit" : "runs")}
        className={styles.root}
        panelClassName={styles.panel}
      />
      {unread > 0 ? (
        <button type="button" className={cls(styles.unread)} onClick={props.onUnread}>
          <Icon name="alert" size="sm" />
          <strong>{plural("lg.unread", unread)}</strong>
        </button>
      ) : null}
    </div>
  );
}
