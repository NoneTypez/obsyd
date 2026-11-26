import { formatNumber, formatUsd } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import { centsPerItem } from "../../../../core/money";
import type { ProjectVolume } from "../../../../core/projects-service";
import { cls } from "../../../../ui/cls";
import { EmptyState } from "../../../../ui/EmptyState";
import { ErrorState } from "../../../../ui/ErrorState";
import { Table } from "../../../../ui/table/Table";
import { SkeletonRows } from "../../SkeletonRows";
import styles from "../Project.module.css";
import type { TabLoad } from "../use-tab-read";
import own from "./Volume.module.css";
import { useUsd, useVolumeColumns } from "./volume-columns";

function Stat(props: { label: string; value: string }) {
  return (
    <div className={cls(styles.stat)}>
      <span className={cls(styles.muted)}>{props.label}</span>
      <strong className={cls(styles.big)}>{props.value}</strong>
    </div>
  );
}

/** The four totals, where the numbers come from, and every profile. */
function Volume(props: { volume: ProjectVolume }) {
  const { t, lang } = useT();
  const usd = useUsd();
  const columns = useVolumeColumns();
  const { volume } = props;
  const perTx = centsPerItem(volume.fees, volume.transactions);
  const avg =
    perTx === null
      ? t("lg.none")
      : formatUsd(lang, perTx, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <div className={cls(own.volume)}>
      <div className={cls(own.stats)}>
        <Stat label={t("pj.vol.txs")} value={formatNumber(lang, volume.transactions)} />
        <Stat label={t("pj.vol.volume")} value={usd(volume.volume)} />
        <Stat label={t("pj.vol.fees")} value={usd(volume.fees)} />
        <Stat label={t("pj.vol.avg")} value={avg} />
      </div>
      <p className={cls(own.source)}>{t("pj.vol.source")}</p>
      <div className={cls(own.table)}>
        <Table
          aria-label={t("pj.tab.volume")}
          columns={columns}
          rows={volume.rows}
          getRowId={(row) => row.profileId}
          labels={{
            selectAll: "",
            row: () => "",
            menu: t("common.button.more"),
            selection: t("common.selection"),
            selected: (count) => formatNumber(lang, count),
          }}
        />
      </div>
    </div>
  );
}

/** «Volume and fees» (J2, J03): placeholders, the failure with «Retry», no transactions yet, or the totals. */
export function VolumeTab(props: { load: TabLoad<ProjectVolume>; onRetry: () => void }) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") {
    return (
      <div className={cls(styles.body)}>
        <SkeletonRows rows={10} />
      </div>
    );
  }
  if (load.kind === "error") {
    return (
      <div className={cls(styles.body)}>
        <ErrorState
          center
          title={t("pj.error.tab")}
          text={t("pj.vol.error")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  if (load.data.transactions === 0) {
    return (
      <div className={cls(styles.body)}>
        <EmptyState
          center
          icon="clock"
          title={t("pj.vol.empty.title")}
          text={t("pj.vol.empty.text")}
        />
      </div>
    );
  }
  return <Volume volume={load.data} />;
}
