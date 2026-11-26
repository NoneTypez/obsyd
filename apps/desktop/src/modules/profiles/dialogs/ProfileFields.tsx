import { useId } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { GroupRow } from "../../../core/profiles-service";
import { cls } from "../../../ui/cls";
import { SelectMenu } from "../../../ui/SelectMenu";
import { Textarea } from "../../../ui/Textarea";
import { TextField } from "../../../ui/TextField";
import styles from "./Dialogs.module.css";

// The value of «No group» and «No proxy» in their selects.
export const NONE = "";

export interface ProfileFieldValues {
  name: string;
  group: string;
  notes: string;
}

/**
 * The form of «New profile» (P02) and «Edit profile» (P04): name (with its error), group, proxy, note. The proxy is
 * chosen on the profile with P05: until then the select offers the current proxy (`proxy`) or «No proxy» only.
 */
export function ProfileFields(props: {
  fields: ProfileFieldValues;
  set: (fields: Partial<ProfileFieldValues>) => void;
  nameError: boolean;
  groups: readonly GroupRow[] | undefined;
  proxy?: string | undefined;
}) {
  const { t } = useT();
  const id = useId();
  const { fields, set } = props;
  const options = [
    { value: NONE, label: t("pr.f.noGroup") },
    ...(props.groups ?? []).map((g) => ({ value: g.id, label: g.name })),
  ];
  return (
    <div className={cls(styles.form)}>
      <TextField
        id={`${id}-name`}
        label={t("pr.f.name")}
        value={fields.name}
        error={props.nameError ? t("pr.f.nameErr") : undefined}
        onChange={(event) => set({ name: event.target.value })}
      />
      <SelectMenu
        id={`${id}-group`}
        label={t("pr.f.group")}
        value={fields.group}
        options={options}
        onChange={(group) => set({ group })}
      />
      <SelectMenu
        id={`${id}-proxy`}
        label={t("pr.f.proxy")}
        value={NONE}
        options={[{ value: NONE, label: props.proxy ?? t("pr.f.noProxy") }]}
        onChange={() => undefined}
      />
      <Textarea
        id={`${id}-note`}
        label={t("pr.f.note")}
        value={fields.notes}
        onChange={(event) => set({ notes: event.target.value })}
      />
    </div>
  );
}
