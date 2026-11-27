import { useT } from "../../../core/i18n/I18nProvider";
import type { RunOptions, RunPlan, TargetsOn } from "../../../core/runs-service";
import { cls } from "../../../ui/cls";
import { Radio, RadioGroup } from "../../../ui/Radio";
import { SelectMenu } from "../../../ui/SelectMenu";
import { TextField } from "../../../ui/TextField";
import styles from "./NewRun.module.css";
import { countOf } from "./new-run-state";
import { Stat } from "./Stat";
import type { NewRunFlow } from "./use-new-run";

const ALL = "all";

/** The figures of the plan and the skipped targets with their reason. */
function Skipped(props: { plan: RunPlan | null }) {
  const { t } = useT();
  const plan = props.plan;
  const none = t("lg.none");
  const skipped = plan?.skipped ?? [];
  return (
    <aside className={cls(styles.skipbox)}>
      <div className={cls(styles.sum)}>
        <Stat label={t("rn.t.sum.targets")} value={plan ? plan.targets.length : none} />
        <Stat
          label={t("rn.t.sum.actions")}
          value={plan ? plan.targets.length * plan.steps.length : none}
        />
        <Stat label={t("rn.t.sum.skipped")} value={plan ? skipped.length : none} />
      </div>
      {skipped.length > 0 ? (
        <>
          <h2 className={cls(styles.title)}>{t("rn.t.skipped.title")}</h2>
          <div className={cls(styles.rejects)}>
            {skipped.map((s) => (
              <div key={s.name} className={cls(styles.reject)}>
                <b>{s.name}</b>
                <span className={cls(styles.muted)}>{t(`rn.t.skip.${s.reason}`)}</span>
              </div>
            ))}
          </div>
          <p className={cls(styles.muted)}>{t("rn.t.skipped.note")}</p>
        </>
      ) : null}
    </aside>
  );
}

/** Step 2: profiles or pool wallets, a group of profiles, how many; the plan beside. */
export function TargetsStep(props: { flow: NewRunFlow; options: RunOptions }) {
  const { t } = useT();
  const { flow } = props;
  const scopes = [
    { value: ALL, label: t("rn.t.scope.all") },
    ...props.options.groups.map((g) => ({
      value: g.id,
      label: t("rn.t.scope.group", { name: g.name }),
    })),
  ];
  const plan = flow.plan?.kind === "ready" ? flow.plan.value : null;
  return (
    <div className={cls(styles.split)}>
      <section className={cls(styles.form)}>
        <RadioGroup
          name="run-on"
          label={t("rn.t.mode")}
          row
          value={flow.draft.on}
          onChange={(on) => flow.set({ on: on as TargetsOn })}
        >
          <Radio value="profiles" label={t("rn.t.mode.profiles")} />
          <Radio value="wallets" label={t("rn.t.mode.wallets")} />
        </RadioGroup>
        {flow.draft.on === "profiles" ? (
          <SelectMenu
            id="run-scope"
            label={t("rn.t.scope")}
            value={flow.draft.groupId ?? ALL}
            options={scopes}
            onChange={(value) => flow.set({ groupId: value === ALL ? null : value })}
          />
        ) : null}
        <TextField
          id="run-count"
          label={t("rn.t.count")}
          mono
          inputMode="numeric"
          value={flow.draft.count}
          invalid={countOf(flow.draft.count) === null}
          hint={t("rn.t.count.hint")}
          onChange={(event) => flow.set({ count: event.target.value })}
        />
      </section>
      <Skipped plan={plan} />
    </div>
  );
}
