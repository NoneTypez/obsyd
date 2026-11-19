import { exportFileName } from "../../core/export-service";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { Banner } from "../Banner";
import { cls } from "../cls";
import fieldStyles from "../Field.module.css";
import styles from "./Result.module.css";
import type { ExportOutcome } from "./use-export-flow";

/** The date in the folder the core made (`obsyd-export-<date>` or `-2`, `-3`…), for the names of its files. */
function folderDate(name: string): string {
  return /(\d{4}-\d{2}-\d{2})/.exec(name)?.[1] ?? "";
}

function Row(props: { label: string; value: string; mono?: boolean }) {
  return (
    <div className={cls(styles.row)} data-mono={props.mono ? "" : undefined}>
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
    </div>
  );
}

/**
 * What was written: where (the name of the file or of the new folder; the window never learns the path), the sets,
 * the rows, and the columns of one set or the files of several. A file with secrets gets the warning to delete it.
 */
export function ExportResult(props: { outcome: ExportOutcome }) {
  const { t, lang } = useT();
  const { report, sets, folder, columns } = props.outcome;
  const multi = sets.length > 1;
  const date = folderDate(report.name);
  return (
    <>
      <dl className={cls(styles.sumbox)}>
        <Row label={t("ex2.done.where")} value={folder ? `${report.name}/` : report.name} mono />
        <Row
          label={t("ex2.done.sets")}
          value={multi ? formatNumber(lang, sets.length) : t(`ex2.ds.${sets[0] ?? ""}`)}
        />
        <Row label={t("ex2.done.rows")} value={formatNumber(lang, report.rows)} />
        {multi ? null : <Row label={t("ex2.done.cols")} value={columns.join(", ")} mono />}
      </dl>
      {multi ? (
        <div className={cls(fieldStyles.field)}>
          <span className={cls(fieldStyles.label)}>{t("ex2.done.files")}</span>
          <ul className={cls(styles.files)}>
            {sets.map((set) => (
              <li key={set}>{exportFileName(set, date)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {report.gatedColumns > 0 ? <Banner>{t("ex2.done.secrets")}</Banner> : null}
    </>
  );
}
