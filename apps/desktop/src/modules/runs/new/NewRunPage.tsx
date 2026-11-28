import { useCallback, useState } from "react";
import { useLocation } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { RunsService } from "../../../core/runs-service";
import { useService } from "../../../core/services";
import { cls } from "../../../ui/cls";
import { ErrorState } from "../../../ui/ErrorState";
import { useReadyHold } from "../../../ui/ReadySignal";
import { Steps } from "../../../ui/Steps";
import { useScrollFade } from "../../../ui/useScrollFade";
import { LimitsStep } from "./LimitsStep";
import { usdText } from "./money";
import styles from "./NewRun.module.css";
import { stepStates } from "./new-run-state";
import { PermitDialog } from "./PermitDialog";
import { PermitStep } from "./PermitStep";
import { PreviewStep } from "./PreviewStep";
import { ProjectStep } from "./ProjectStep";
import { TargetsStep } from "./TargetsStep";
import { type NewRunFlow, type NewRunStart, startOf, useNewRun } from "./use-new-run";
import { WizardFoot } from "./WizardFoot";

function Body(props: { flow: NewRunFlow }) {
  const { t } = useT();
  const { flow } = props;
  if (flow.options.kind === "error")
    return (
      <ErrorState title={t("rn.error.title")} text={t("rn.error.text")} onRetry={flow.retry} />
    );
  if (flow.options.kind === "loading") return null;
  const options = flow.options.value;
  if (flow.step === "project") return <ProjectStep flow={flow} options={options} />;
  if (flow.step === "targets") return <TargetsStep flow={flow} options={options} />;
  if (flow.step === "limits") return <LimitsStep flow={flow} />;
  if (flow.step === "preview") return <PreviewStep flow={flow} />;
  return <PermitStep flow={flow} />;
}

function Wizard(props: { service: RunsService; opened: NewRunStart }) {
  const { lang } = useT();
  const money = useCallback((plain: string) => usdText(lang, plain), [lang]);
  const flow = useNewRun(props.service, props.opened, money);
  const fade = useScrollFade(flow.step);
  const planning = flow.plan?.kind === "loading";
  // The preview waits for the trial's first report (RN03b); the loading state of the reference stands half way.
  const unread = flow.dry.kind === "checking" && flow.dry.report === null;
  useReadyHold(flow.options.kind === "loading" || planning || unread);
  const { t } = useT();
  const steps = stepStates(flow.step).map(({ step, state }) => ({
    label: t(`rn.step.${step}`),
    state,
  }));
  return (
    <section className={cls(styles.card)}>
      <Steps label={t("rn.new")} steps={steps} />
      <div ref={fade.ref} onScroll={fade.check} className={cls(styles.body)}>
        <Body flow={flow} />
      </div>
      <div className={cls(styles.foot)}>
        <WizardFoot flow={flow} />
      </div>
      {flow.permit && flow.plan?.kind === "ready" ? (
        <PermitDialog flow={flow} {...(props.opened.permit ? { autoFocus: false } : {})} />
      ) : null}
    </section>
  );
}

/**
 * The new-run wizard (RN-02, RN03, ADR 0087) under «← Runs»: project and plugin, targets, limits, preview and the
 * permission confirmed by the typed number of targets. «New run like this» opens it on the limits of that run.
 * The preview runs the trial of the plan (RN03b).
 */
export function NewRunPage() {
  const service = useService("runs");
  const dev = useService("dev");
  const location = useLocation();
  const { lang } = useT();
  const [opened] = useState(() =>
    startOf(location.state, dev?.runNew, (plain) => usdText(lang, plain)),
  );
  if (!service) return null;
  return <Wizard service={service} opened={opened} />;
}
