import { formatUsdRaw, shortAddress } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { DryRunReport, RunPlan } from "../../../core/runs-service";
import { cls } from "../../../ui/cls";
import { usdShort } from "../runs-view";
import { SkeletonRows } from "../SkeletonRows";
import { DryPanel } from "./DryPanel";
import { estimateOf } from "./dry-view";
import styles from "./NewRun.module.css";
import { Stat } from "./Stat";
import type { NewRunFlow } from "./use-new-run";

/** The preview shows the first targets; the rest is one line. */
const SHOWN = 8;
/** A target's estimate in cents, as the reference shows it (`$14.00`). */
const CENTS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

function Targets(props: { plan: RunPlan; report: DryRunReport | null }) {
  const { t, plural, lang } = useT();
  const { plan, report } = props;
  const rest = plan.targets.length - SHOWN;
  return (
    <div>
      <table className={cls(styles.table)} aria-label={t("rn.v.stat.targets")}>
        <thead>
          <tr>
            <th>{t("rn.v.col.target")}</th>
            <th>{t("rn.v.col.wallet")}</th>
            <th>{t("rn.v.col.steps")}</th>
            <th>{t("rn.v.col.est")}</th>
          </tr>
        </thead>
        <tbody>
          {plan.targets.slice(0, SHOWN).map((target) => {
            const estimate = estimateOf(report, target.address);
            return (
              <tr key={target.address}>
                <td>{target.name || shortAddress(target.address)}</td>
                <td className={cls(styles.address)} title={target.address}>
                  {shortAddress(target.address)}
                </td>
                <td className={cls(styles.muted)}>{plan.steps.join(", ")}</td>
                <td>
                  {estimate
                    ? formatUsdRaw(lang, estimate.raw, estimate.decimals, CENTS)
                    : t("lg.none")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rest > 0 ? <p className={cls(styles.more)}>{plural("rn.v.more", rest)}</p> : null}
    </div>
  );
}

/**
 * Step 4: the targets, the planned actions, the wallets that sign and the trial beside them (RN03b, ADR 0088): each
 * target's estimate and the totals fill in as the core checks them, exact until the screen rounds them.
 */
export function PreviewStep(props: { flow: NewRunFlow }) {
  const { t, lang } = useT();
  const { dry } = props.flow;
  const plan = props.flow.plan?.kind === "ready" ? props.flow.plan.value : null;
  const report = dry.kind === "ready" || dry.kind === "checking" ? dry.report : null;
  const none = t("lg.none");
  return (
    <>
      <div className={cls(styles.sum)}>
        <Stat label={t("rn.v.stat.targets")} value={plan ? plan.targets.length : none} />
        <Stat
          label={t("rn.v.stat.actions")}
          value={plan ? plan.targets.length * plan.steps.length : none}
        />
        <Stat label={t("rn.v.stat.est")} value={report ? usdShort(lang, report.spend) : none} />
        <Stat label={t("rn.v.stat.gas")} value={report ? usdShort(lang, report.gas) : none} />
      </div>
      {plan ? (
        <div className={cls(styles.cols)}>
          <Targets plan={plan} report={report} />
          <DryPanel flow={props.flow} plan={plan} />
        </div>
      ) : (
        <SkeletonRows rows={8} />
      )}
    </>
  );
}
