import { useT } from "../../../core/i18n/I18nProvider";
import type { RunOptions, RunProjectOption } from "../../../core/runs-service";
import { cls } from "../../../ui/cls";
import { Field } from "../../../ui/Field";
import { Pill, type PillKind } from "../../../ui/Pill";
import { Radio, RadioGroup } from "../../../ui/Radio";
import { SelectMenu } from "../../../ui/SelectMenu";
import styles from "./NewRun.module.css";
import { pluginChoices } from "./new-run-state";
import type { NewRunFlow } from "./use-new-run";

// The pill of a project's status as the wizard draws it (prototype runs.js `projectStep`): the word only.
const KIND: Partial<Record<RunProjectOption["status"], PillKind>> = {
  claim: "done",
  active: "run",
};

function Aside(props: { project: RunProjectOption }) {
  const { t, plural } = useT();
  const kind = KIND[props.project.status];
  return (
    <span className={cls(styles.proj)}>
      <Pill icon={null} {...(kind ? { kind } : {})}>
        {t(`dash.status.${props.project.status}`)}
      </Pill>
      <span>{plural("rn.p.profiles", props.project.profiles)}</span>
    </span>
  );
}

/** Step 1: the project (a radio list) and its plugin; a disabled plugin is listed but cannot be chosen. */
export function ProjectStep(props: { flow: NewRunFlow; options: RunOptions }) {
  const { t } = useT();
  const { flow, options } = props;
  const project = flow.project;
  return (
    <div className={cls(styles.split)}>
      <section className={cls(styles.form)}>
        <RadioGroup
          name="run-project"
          label={t("rn.p.project")}
          value={flow.draft.projectId ?? ""}
          onChange={(projectId) => flow.set({ projectId, pluginId: null })}
        >
          {options.projects.map((p) => (
            <Radio key={p.id} value={p.id} label={p.name} strong aside={<Aside project={p} />} />
          ))}
        </RadioGroup>
      </section>
      <section className={cls(styles.form)}>
        {project ? (
          <SelectMenu
            id="run-plugin"
            label={t("rn.p.plugin")}
            value={flow.plugin ?? ""}
            options={pluginChoices(project, options.plugins)}
            onChange={(pluginId) => flow.set({ pluginId })}
            hint={t("rn.p.pluginHint")}
          />
        ) : (
          <Field id="run-plugin" label={t("rn.p.plugin")} labelAs="text">
            <p className={cls(styles.muted)}>{t("rn.p.none")}</p>
          </Field>
        )}
      </section>
    </div>
  );
}
