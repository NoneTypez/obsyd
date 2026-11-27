import { useT } from "../../core/i18n/I18nProvider";
import type { PluginRow } from "../../core/plugins-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import { Skeleton } from "../../ui/Skeleton";
import type { RowActions } from "./PluginCells";
import styles from "./Plugins.module.css";
import { PluginsTable } from "./PluginsTable";
import type { PluginsTab } from "./plugins-view";
import type { PluginsLoad } from "./use-plugins";

// prototype plugins.js `skel`: eight rows of five bars.
const BARS = ["34%", "14%", "20%", "12%", "10%"];

function Loading() {
  return (
    <div className={cls(styles.pad)}>
      {Array.from({ length: 8 }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
        <div key={row} className={cls(styles.skelrow)}>
          {BARS.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** What the card shows: placeholders, the failure, nothing installed, nothing of the status, or the table. */
export function PluginsBody(props: {
  tab: PluginsTab;
  load: PluginsLoad;
  rows: PluginRow[];
  /** Every row of the tab's kind (the filter aside). */
  any: boolean;
  actions: RowActions;
  onRetry: () => void;
  onInstall: (() => void) | undefined;
}) {
  const { t } = useT();
  const { load, tab } = props;
  const pre = tab === "adapters" ? "pl.ad." : "pl.";
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    return (
      <div className={cls(styles.pad, styles.page)}>
        <ErrorState
          center
          title={t(`${pre}error.title`)}
          text={t(`${pre}error.text`)}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  if (!props.any) {
    const action = (
      <Button kind="primary" icon="plus" onClick={props.onInstall}>
        {t(tab === "adapters" ? "pl.installAdapter" : "pl.install")}
      </Button>
    );
    const icon = tab === "adapters" ? "exchanges" : "plugins";
    return (
      <div className={cls(styles.pad, styles.page)}>
        <EmptyState
          center
          icon={icon}
          title={t(`${pre}empty.title`)}
          text={t(`${pre}empty.text`)}
          action={action}
        />
      </div>
    );
  }
  if (props.rows.length === 0) {
    return (
      <div className={cls(styles.pad, styles.page)}>
        <EmptyState center icon="plugins" text={t("pl.empty.filter")} />
      </div>
    );
  }
  return (
    <div className={cls(styles.scroll)}>
      {tab === "adapters" ? (
        <p className={cls(styles.muted, styles.lead)}>{t("pl.ad.lead")}</p>
      ) : null}
      <PluginsTable tab={tab} rows={props.rows} actions={props.actions} />
    </div>
  );
}
