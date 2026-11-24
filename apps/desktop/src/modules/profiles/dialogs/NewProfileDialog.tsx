import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfileGroups, ProfilesService } from "../../../core/profiles-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { SelectMenu } from "../../../ui/SelectMenu";
import { Textarea } from "../../../ui/Textarea";
import { TextField } from "../../../ui/TextField";
import styles from "./Dialogs.module.css";
import { Failed } from "./Failed";
import { useChange } from "./use-change";

// The value of «No group» and «No proxy» in their selects.
const NONE = "";

interface Fields {
  name: string;
  group: string;
  notes: string;
}

/** The form of the dialog: name (with its error), group, proxy («No proxy» only until P05), note. */
function ProfileFields(props: {
  fields: Fields;
  set: (fields: Partial<Fields>) => void;
  nameError: boolean;
  groups: ProfileGroups | undefined;
}) {
  const { t } = useT();
  const id = useId();
  const { fields, set } = props;
  const options = [
    { value: NONE, label: t("pr.f.noGroup") },
    ...(props.groups?.groups ?? []).map((g) => ({ value: g.id, label: g.name })),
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
        options={[{ value: NONE, label: t("pr.f.noProxy") }]}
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

/**
 * «New profile» (PR-03, P02): a name, a group, a note. An empty name is refused under the field before the core is
 * asked (and when the core refuses it). The proxy is chosen on the profile (P05).
 */
export function NewProfileDialog(props: {
  service: ProfilesService | undefined;
  groups: ProfileGroups | undefined;
  /** A reference state: the field error shown, the focus off the controls. */
  start?: { nameError: boolean; still: boolean };
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const [fields, setFields] = useState<Fields>({ name: "", group: NONE, notes: "" });
  const [nameError, setNameError] = useState(props.start?.nameError === true);
  const change = useChange();
  const set = (next: Partial<Fields>) => {
    setFields((old) => ({ ...old, ...next }));
    if (next.name !== undefined) setNameError(false);
  };
  const create = () => {
    const { service } = props;
    if (!fields.name.trim()) return setNameError(true);
    if (!service) return;
    const request = { name: fields.name, groupId: fields.group || null, notes: fields.notes };
    const empty = (error: unknown) => error === "NameEmpty" && setNameError(true) === undefined;
    void change.run(() => service.create(request), props.onDone, empty);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.start?.still !== true}
      icon="profiles"
      title={t("pr.dlg.new.title")}
      body=""
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="create" kind="primary" loading={change.status === "busy"} onClick={create}>
          {t("pr.dlg.new.action")}
        </Button>,
      ]}
    >
      <ProfileFields fields={fields} set={set} nameError={nameError} groups={props.groups} />
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
