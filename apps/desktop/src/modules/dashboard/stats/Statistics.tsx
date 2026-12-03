import type { DashboardOverview } from "../../../core/dashboard-service";
import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import styles from "../tiles.module.css";

/** «Statistics» (DB-06): what the vault holds and the runs of the last seven days (one read: the overview). */
export function Statistics(props: { overview: DashboardOverview }) {
  const { t, lang } = useT();
  const { stats } = props.overview;
  const items: [string, number][] = [
    ["profiles", stats.profiles],
    ["wallets", props.overview.wallets],
    ["networks", stats.networks],
    ["exchanges", stats.exchangeAccounts],
    ["runsDone", stats.runsDone],
    ["runsFailed", stats.runsWithErrors],
  ];
  return (
    <dl className={cls(styles.stats)}>
      {items.map(([key, value]) => (
        <div key={key}>
          <dt>{t(`dash.stats.${key}`)}</dt>
          <dd className={cls(key === "runsFailed" && styles.negative)}>
            {formatNumber(lang, value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
