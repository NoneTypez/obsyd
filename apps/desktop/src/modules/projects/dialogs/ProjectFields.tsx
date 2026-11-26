import { useId } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ChainKey, ProjectInput, ProjectStatus } from "../../../core/projects-service";
import { chainOf } from "../../../ui/brand/chains";
import { Checkbox } from "../../../ui/Checkbox";
import { cls } from "../../../ui/cls";
import { Field } from "../../../ui/Field";
import { SelectMenu } from "../../../ui/SelectMenu";
import { Textarea } from "../../../ui/Textarea";
import { TextField } from "../../../ui/TextField";
import { statusKey } from "../projects-view";
import styles from "./Dialogs.module.css";

// The networks and the statuses of the form in the order of the reference.
const NETWORKS: readonly ChainKey[] = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"];
const STATUSES: readonly ProjectStatus[] = ["new", "active", "claim", "ended"];

/** The networks ticked, kept in the order of the reference. */
function toggle(chains: readonly ChainKey[], chain: ChainKey, on: boolean): ChainKey[] {
  return NETWORKS.filter((key) => (key === chain ? on : chains.includes(key)));
}

/** The form of «New project» and «Edit project» (PJ-03): name (with its error), description, networks, status. */
export function ProjectFields(props: {
  fields: ProjectInput;
  set: (fields: Partial<ProjectInput>) => void;
  nameError: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const { fields, set } = props;
  const statuses = STATUSES.map((status) => ({ value: status, label: t(statusKey(status)) }));
  return (
    <div className={cls(styles.form)}>
      <TextField
        id={`${id}-name`}
        label={t("pj.form.name")}
        value={fields.name}
        error={props.nameError ? t("pj.form.name.error") : undefined}
        onChange={(event) => set({ name: event.target.value })}
      />
      <Textarea
        id={`${id}-desc`}
        label={t("pj.form.desc")}
        value={fields.description}
        onChange={(event) => set({ description: event.target.value })}
      />
      <Field id={`${id}-nets`} label={t("pj.form.networks")} labelAs="text">
        <div className={cls(styles.checks)}>
          {NETWORKS.map((chain) => (
            <Checkbox
              key={chain}
              id={`${id}-net-${chain}`}
              label={chainOf(chain).label}
              checked={fields.chains.includes(chain)}
              onChange={(on) => set({ chains: toggle(fields.chains, chain, on) })}
            />
          ))}
        </div>
      </Field>
      <SelectMenu
        id={`${id}-status`}
        label={t("pj.form.status")}
        value={fields.status}
        options={statuses}
        onChange={(status) => set({ status: status as ProjectStatus })}
      />
    </div>
  );
}
