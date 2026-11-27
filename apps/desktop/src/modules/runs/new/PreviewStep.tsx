import { shortAddress } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { RunPlan } from "../../../core/runs-service";
import { cls } from "../../../ui/cls";
import { SkeletonRows } from "../SkeletonRows";
import styles from "./NewRun.module.css";
import { Stat } from "./Stat";
import type { NewRunFlow } from "./use-new-run";

/** The preview shows the first targets; the rest is one line. */
const SHOWN = 8;

function Targets(props: { plan: RunPlan }) {
  const { t, plural } = useT();
  const { plan } = props;
  const rest = plan.targets.length - SHOWN;
  return (
    <div>
      <table className={cls(styles.table)}>
        <thead>
          <tr>
            <th>{t("rn.v.col.target")}</th>
            <th>{t("rn.v.col.wallet")}</th>
            <th>{t("rn.v.col.steps")}</th>
            <th>{t("rn.v.col.est")}</th>
          </tr>
        </thead>
        <tbody>
          {plan.targets.slice(0, SHOWN).map((target) => (
            <tr key={target.address}>
              <td>{target.name || shortAddress(target.address)}</td>
              <td className={cls(styles.address)} title={target.address}>
                {shortAddress(target.address)}
              </td>
              <td className={cls(styles.muted)}>{plan.steps.join(", ")}</td>
              <td>{t("lg.none")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rest > 0 ? <p className={cls(styles.more)}>{plural("rn.v.more", rest)}</p> : null}
    </div>
  );
}

/**
 * Step 4: the targets, the planned actions and the wallets that sign. The estimates and the dry run come with
 * RN03b (ADR 0087): until then they read «—».
 */
export function PreviewStep(props: { flow: NewRunFlow }) {
  const { t } = useT();
  const plan = props.flow.plan?.kind === "ready" ? props.flow.plan.value : null;
  const none = t("lg.none");
  return (
    <>
      <div className={cls(styles.sum)}>
        <Stat label={t("rn.v.stat.targets")} value={plan ? plan.targets.length : none} />
        <Stat
          label={t("rn.v.stat.actions")}
          value={plan ? plan.targets.length * plan.steps.length : none}
        />
        <Stat label={t("rn.v.stat.est")} value={none} />
        <Stat label={t("rn.v.stat.gas")} value={none} />
      </div>
      {plan ? <Targets plan={plan} /> : <SkeletonRows rows={8} />}
    </>
  );
}
