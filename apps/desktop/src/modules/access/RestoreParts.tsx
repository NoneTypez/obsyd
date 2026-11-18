import { useNavigate } from "react-router";
import type { BackupFileInfo, RestoreReport } from "../../core/bindings";
import { formatNumber, formatPercent } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { Icon } from "../../ui/Icon";
import { Meter } from "../../ui/Meter";
import styles from "./Access.module.css";

/** The chosen file: its name without the extension and its size. The path stays in the core. */
export function FileRow(props: { file: BackupFileInfo }) {
  const { t, lang } = useT();
  return (
    <div className={cls(styles.filerow)}>
      <Icon name="file" size="sm" />
      <span className={cls(styles.filename)}>{props.file.name}</span>
      <span className={cls(styles.muted)}>
        {t("access.restore.size", { size: formatNumber(lang, props.file.sizeKb) })}
      </span>
    </div>
  );
}

/** The bar and the words under it while the core restores. */
export function RestoreBar(props: { percent: number }) {
  const { t, lang } = useT();
  return (
    <div className={cls(styles.progress)}>
      <Meter value={props.percent} label={t("common.progress")} stop={false} />
      <p className={cls(styles.muted)}>
        {t("access.restore.loading", { percent: formatPercent(lang, props.percent / 100) })}
      </p>
    </div>
  );
}

/** What came back: three counts, and the way into the application. */
export function RestoreResult(props: { report: RestoreReport }) {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const counts = [
    ["access.restore.done.profiles", props.report.profiles],
    ["access.restore.done.wallets", props.report.wallets],
    ["access.restore.done.exchanges", props.report.exchangeAccounts],
  ] as const;
  return (
    <>
      <dl className={cls(styles.stats)}>
        {counts.map(([key, count]) => (
          <div key={key}>
            <dt>{t(key)}</dt>
            <dd>{formatNumber(lang, count)}</dd>
          </div>
        ))}
      </dl>
      <div className={cls(styles.actions)}>
        <Button kind="primary" size="lg" block onClick={() => navigate("/", { replace: true })}>
          {t("access.restore.done.open")}
        </Button>
      </div>
    </>
  );
}
