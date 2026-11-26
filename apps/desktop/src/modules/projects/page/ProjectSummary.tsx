import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { ChainStack } from "../../../ui/brand/ChainStack";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import { statusPill } from "../projects-view";
import styles from "./Project.module.css";
import type { SummaryLoad } from "./use-project-page";

function Stat(props: { term: string; children: React.ReactNode }) {
  return (
    <div className={cls(styles.stat)}>
      <span className={cls(styles.muted)}>{props.term}</span>
      {props.children}
    </div>
  );
}

/** The head of the card: status, networks, profiles, finished, tasks and plugins (PJ-02). It is the project's row
 * of the list, so it stands while the checklist loads or fails; before it is read the band stays empty. */
export function ProjectSummary(props: { load: SummaryLoad }) {
  const { t, lang } = useT();
  if (props.load.kind !== "ready") return <div className={cls(styles.sum)} />;
  const { row } = props.load;
  const pill = statusPill(row.status);
  const number = (value: number) => formatNumber(lang, value);
  const { done, total } = row.profiles;
  return (
    <div className={cls(styles.sum)}>
      <Stat term={t("pj.sum.status")}>
        <span>
          <Pill icon={null} {...(pill.kind ? { kind: pill.kind } : {})}>
            {t(pill.key)}
          </Pill>
        </span>
      </Stat>
      <Stat term={t("pj.sum.networks")}>
        <ChainStack chains={row.chains} slots={row.chains.length} />
      </Stat>
      <Stat term={t("pj.sum.profiles")}>
        <strong>{number(total)}</strong>
      </Stat>
      <Stat term={t("pj.sum.finished")}>
        <strong className={cls(styles.big)}>
          {t("pj.progress", { done: number(done), total: number(total) })}
        </strong>
      </Stat>
      <Stat term={t("pj.sum.tasks")}>
        <strong>{number(row.tasks)}</strong>
      </Stat>
      <Stat term={t("pj.sum.plugins")}>
        <strong>{number(row.plugins)}</strong>
      </Stat>
    </div>
  );
}
