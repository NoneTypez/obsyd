import { formatNumber, formatPercent } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ImportSummary, KeyFileInfo } from "../../../core/wallets-service";
import { Banner } from "../../../ui/Banner";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import { Meter } from "../../../ui/Meter";
import { Pill } from "../../../ui/Pill";
import styles from "./Import.module.css";
import { isAllRejected, percentOf, reasonKey } from "./import-state";

/** The chosen file: its name and its non-blank lines (the core never sends the path). */
export function FileRow(props: { file: KeyFileInfo }) {
  const { plural } = useT();
  return (
    <div className={cls(styles.file)}>
      <Icon name="file" />
      <span className={cls(styles.name)}>{props.file.name}</span>
      <span className={cls(styles.muted)}>{plural("wl.imp.lines", props.file.lines)}</span>
    </div>
  );
}

/** How far the core has read, in whole percents. */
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

/** The one line about a refused file, import or deletion (no sentence of its own in the catalog, Q58). */
export function Failed() {
  const { t } = useT();
  return <p className={cls(styles.failed)}>{t("wl.error.text")}</p>;
}

/** The counts, every refused line by number and reason, and the offer to delete the file when keys came in. */
export function Report(props: { summary: ImportSummary }) {
  const { t, lang } = useT();
  const { summary } = props;
  const count = (n: number) => ({ count: formatNumber(lang, n) });
  const none = isAllRejected(summary);
  const refused = summary.refused.length;
  return (
    <>
      <div className={cls(styles.stats)}>
        <Pill kind={none ? "failed" : "done"}>{t("wl.imp.accepted", count(summary.accepted))}</Pill>
        <Pill {...(refused > 0 ? { kind: "failed" as const } : {})} icon="alert">
          {t("wl.imp.rejected", count(refused))}
        </Pill>
      </div>
      <ul className={cls(styles.rejects)}>
        {summary.refused.map((row) => (
          <li key={row.line} className={cls(styles.reject)}>
            <span className={cls(styles.line)}>{t("wl.imp.line", { line: row.line })}</span>
            <span>{t(reasonKey(row.reason))}</span>
          </li>
        ))}
      </ul>
      {none ? null : <Banner title={t("wl.imp.delete.title")}>{t("wl.imp.delete.text")}</Banner>}
    </>
  );
}
