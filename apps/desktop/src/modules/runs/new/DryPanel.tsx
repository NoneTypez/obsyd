import { useT } from "../../../core/i18n/I18nProvider";
import type { RunPlan } from "../../../core/runs-service";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import { Meter } from "../../../ui/Meter";
import { passedOf, percentOf, problemsOf } from "./dry-view";
import styles from "./NewRun.module.css";
import type { NewRunFlow } from "./use-new-run";

function Checking(props: { done: number; total: number; percent: number }) {
  const { t } = useT();
  return (
    <>
      <p className={cls(styles.dryline)}>
        <Icon name="refresh" size="sm" />
        <span>{t("rn.v.dry.loading", { done: props.done, total: props.total })}</span>
      </p>
      <Meter value={props.percent} label={t("common.progress")} stop={false} />
      <p className={cls(styles.muted)}>{t("rn.v.dry.wait")}</p>
    </>
  );
}

function Result(props: { flow: NewRunFlow; plan: RunPlan }) {
  const { t } = useT();
  const { dry } = props.flow;
  if (dry.kind !== "ready") return null;
  const problems = problemsOf(dry.report, props.plan);
  const title = t("rn.v.dry.result", { ok: passedOf(dry.report), total: dry.report.total });
  return (
    <>
      <Banner title={title} {...(problems.length === 0 ? { tone: "ok" as const } : {})}>
        {t("rn.v.dry.note")}
      </Banner>
      {problems.length > 0 ? (
        <div className={cls(styles.rejects)}>
          {problems.map((problem) => (
            <div key={problem.name} className={cls(styles.reject)}>
              <b>{problem.name}</b>
              <span className={cls(styles.muted)}>{t(problem.key)}</span>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

/**
 * «Dry run» beside the preview (RN03b, ADR 0088): the check of every target without signing — its progress, then
 * how many pass and which targets will not; a trial broken off reads the runs' error with «Retry».
 */
export function DryPanel(props: { flow: NewRunFlow; plan: RunPlan }) {
  const { t } = useT();
  const { dry, retryDry } = props.flow;
  const report = dry.kind === "checking" ? dry.report : null;
  return (
    <aside className={cls(styles.dry)}>
      <h2 className={cls(styles.title)}>{t("rn.v.dry.title")}</h2>
      {dry.kind === "checking" ? (
        <Checking
          done={report?.done ?? 0}
          total={report?.total ?? props.plan.targets.length}
          percent={report ? percentOf(report) : 0}
        />
      ) : null}
      {dry.kind === "ready" ? <Result flow={props.flow} plan={props.plan} /> : null}
      {dry.kind === "error" ? (
        <>
          <p className={cls(styles.muted)}>{t("rn.error.text")}</p>
          <div>
            <Button kind="ghost" size="sm" onClick={retryDry}>
              {t("common.button.retry")}
            </Button>
          </div>
        </>
      ) : null}
    </aside>
  );
}
