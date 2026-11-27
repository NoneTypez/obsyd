import type { ReactNode } from "react";
import { formatDate } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginRow } from "../../../core/plugins-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import { shortHash } from "../plugins-view";
import styles from "./Page.module.css";

function Stat(props: { label: string; children: ReactNode }) {
  return (
    <div className={cls(styles.stat)}>
      <span className={cls(styles.muted)}>{props.label}</span>
      {props.children}
    </div>
  );
}

/** «Enabled» with a check or «Disabled» with a stop: the word always comes with the state. */
export function StatusPill(props: { enabled: boolean }) {
  const { t } = useT();
  return props.enabled ? (
    <Pill kind="done">{t("pl.status.on")}</Pill>
  ) : (
    <Pill icon="stop">{t("pl.status.off")}</Pill>
  );
}

/** The whole hash goes to the clipboard; the summary shows its eight and four digits (ADR 0080 p. 11). */
function HashStat(props: { hash: string }) {
  const { t } = useT();
  return (
    <span className={cls(styles.hashrow)}>
      <span className={cls(styles.mono)} title={props.hash}>
        {shortHash(props.hash)}
      </span>
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="copy"
        aria-label={t("pl.sum.copy")}
        onClick={() => void navigator.clipboard?.writeText(props.hash)}
      />
    </span>
  );
}

/** The summary of the card (prototype `pl__sum`): version, status, code hash, install day and the projects. */
export function PluginSummary(props: { row: PluginRow; used: number }) {
  const { t, plural, lang } = useT();
  const { row } = props;
  return (
    <section className={cls(styles.card, styles.sum)}>
      <div className={cls(styles.sumrow)}>
        <Stat label={t("pl.sum.version")}>
          <strong className={cls(styles.big)}>v{row.version}</strong>
        </Stat>
        <Stat label={t("pl.sum.status")}>
          <span>
            <StatusPill enabled={row.enabled} />
          </span>
        </Stat>
        <Stat label={t("pl.sum.hash")}>
          <HashStat hash={row.hash} />
        </Stat>
        <Stat label={t("pl.sum.installed")}>
          <strong>{formatDate(lang, row.installedAt)}</strong>
        </Stat>
        <Stat label={t("pl.sum.used")}>
          <strong>
            {props.used > 0 ? plural("pl.used.count", props.used) : t("pl.used.none")}
          </strong>
        </Stat>
      </div>
    </section>
  );
}
