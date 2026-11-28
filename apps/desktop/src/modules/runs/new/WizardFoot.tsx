import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { STEPS, type WizardStep } from "./new-run-state";
import type { NewRunFlow } from "./use-new-run";

function nextOf(step: WizardStep): WizardStep {
  return STEPS[Math.min(STEPS.indexOf(step) + 1, STEPS.length - 1)] ?? step;
}

function previousOf(step: WizardStep): WizardStep {
  return STEPS[Math.max(STEPS.indexOf(step) - 1, 0)] ?? step;
}

/**
 * Whether the step lets the person go on: a plugin that can run, targets, all three limits, a read plan — and on the
 * preview a trial that went through (RN03b): «Continue to permission» stays closed while it checks.
 */
function canGoOn(flow: NewRunFlow): boolean {
  const planned = flow.plan?.kind === "ready" && flow.plan.value.targets.length > 0;
  if (flow.step === "project") return flow.project !== null && flow.plugin !== null;
  if (flow.step === "limits") return flow.limits.input !== null && flow.request !== null;
  if (flow.step === "preview") return planned && flow.dry.kind === "ready";
  return planned;
}

/** «Cancel»/«Back» and «Next», «Continue to permission» or «Start run» (prototype `wizFoot`). */
export function WizardFoot(props: { flow: NewRunFlow }) {
  const { t } = useT();
  const navigate = useNavigate();
  const { flow } = props;
  const first = flow.step === "project";
  const back = first ? () => navigate("/runs") : () => flow.go(previousOf(flow.step));
  const ok = canGoOn(flow);
  const forward =
    flow.step === "permit" ? (
      <Button kind="primary" icon="key" disabled={!ok} onClick={() => flow.setPermit(true)}>
        {t("rn.perm.action")}
      </Button>
    ) : (
      <Button kind="primary" disabled={!ok} onClick={() => flow.go(nextOf(flow.step))}>
        {flow.step === "preview" ? t("rn.v.start") : t("rn.w.next")}
      </Button>
    );
  return (
    <>
      <Button kind="ghost" onClick={back}>
        {first ? t("rn.w.cancel") : t("rn.w.back")}
      </Button>
      {forward}
    </>
  );
}
