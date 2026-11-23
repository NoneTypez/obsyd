import type { CsvReport } from "../../../../core/deposits-service";
import { formatNumber, formatPercent } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import { cls } from "../../../../ui/cls";
import { Icon } from "../../../../ui/Icon";
import { Meter } from "../../../../ui/Meter";
import { Pill } from "../../../../ui/Pill";
import { csvReasonKey } from "./addresses-view";
import { allRejected, percentOf } from "./csv-state";
import styles from "./Files.module.css";

export function FileRow(props: { name: string; lines: number }) {
  const { plural } = useT();
  return (
    <div className={cls(styles.file)}>
      <Icon name="file" />
      <span className={cls(styles.name)}>{props.name}</span>
      <span className={cls(styles.muted)}>{plural("wl.imp.lines", props.lines)}</span>
    </div>
  );
}

export function Columns() {
  const { t } = useT();
  return (
    <div className={cls(styles.field)}>
      <span className={cls(styles.label)}>{t("ex.csv.format")}</span>
      <p className={cls(styles.code)}>{t("ex.csv.columns")}</p>
    </div>
  );
}

export function Reading(props: { done: number; total: number }) {
  const { t, lang } = useT();
  const percent = percentOf(props.done, props.total);
  return (
    <div className={cls(styles.progress)}>
      <Meter value={percent} label={t("common.progress")} stop={false} />
      <p className={cls(styles.muted)}>
        {t("wl.imp.loading", { percent: formatPercent(lang, percent / 100) })}
      </p>
    </div>
  );
}

/** The counts and every refused row by its line and reason; no address is shown. */
export function Report(props: { report: CsvReport }) {
  const { t, lang } = useT();
  const { report } = props;
  const count = (n: number) => ({ count: formatNumber(lang, n) });
  const refused = report.refused.length;
  return (
    <>
      <div className={cls(styles.stats)}>
        <Pill
          kind={allRejected(report) ? "failed" : "done"}
          icon={allRejected(report) ? "alert" : "check"}
        >
          {t("wl.imp.accepted", count(report.accepted))}
        </Pill>
        <Pill {...(refused > 0 ? { kind: "failed" as const } : {})} icon="alert">
          {t("wl.imp.rejected", count(refused))}
        </Pill>
      </div>
      <ul className={cls(styles.rejects)}>
        {report.refused.map((row) => (
          <li key={row.line} className={cls(styles.reject)}>
            <span className={cls(styles.line)}>{t("wl.imp.line", { line: row.line })}</span>
            <span>{t(csvReasonKey(row.reason))}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
