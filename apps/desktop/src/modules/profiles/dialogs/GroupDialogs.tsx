import { useId, useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { GroupRow, ProfilesService } from "../../../core/profiles-service";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { TextField } from "../../../ui/TextField";
import { Failed } from "./Failed";
import { useChange } from "./use-change";

interface Common {
  service: ProfilesService | undefined;
  /** A reference state keeps the focus off the controls. */
  still?: boolean;
  onClose: () => void;
  onDone: () => void;
}

const opened = (onClose: () => void) => (open: boolean) => (open ? undefined : onClose());

/**
 * «New group» and «Rename group» (PR-04, P02): one name field. An empty name or one another group has is marked on
 * the field and not sent (the catalog has no words for it yet: Q87); the core trims and checks again.
 */
export function GroupNameDialog(props: Common & { group?: GroupRow; names: readonly string[] }) {
  const { t } = useT();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(props.group?.name ?? "");
  const [invalid, setInvalid] = useState(false);
  const change = useChange();
  const { group, service } = props;
  const save = () => {
    const trimmed = name.trim();
    const used = props.names.some((other) => other === trimmed && other !== group?.name);
    if (!trimmed || used) {
      setInvalid(true);
      field.current?.focus();
      return;
    }
    if (!service) return;
    const send = group
      ? () => service.renameGroup(group.id, name)
      : () => service.createGroup(name);
    const taken = (error: unknown) => {
      if (error !== "NameTaken") return false;
      setInvalid(true);
      return true;
    };
    void change.run(send, props.onDone, taken);
  };
  return (
    <Dialog
      open
      onOpenChange={opened(props.onClose)}
      autoFocus={props.still !== true}
      icon="folder"
      title={t(group ? "pr.grp.rename.title" : "pr.grp.new.title")}
      body=""
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="save" kind="primary" loading={change.status === "busy"} onClick={save}>
          {t(group ? "common.button.save" : "pr.grp.create")}
        </Button>,
      ]}
    >
      <TextField
        ref={field}
        id={`${id}-name`}
        label={t("pr.grp.name")}
        value={name}
        invalid={invalid}
        onChange={(event) => {
          setName(event.target.value);
          setInvalid(false);
        }}
      />
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}

/** «Delete group» (PR-04, P02): its profiles stay and move to «No group». */
export function GroupDeleteDialog(props: Common & { group: GroupRow }) {
  const { t, plural } = useT();
  const change = useChange();
  const { group, service } = props;
  const remove = () => {
    if (service) void change.run(() => service.deleteGroup(group.id), props.onDone);
  };
  return (
    <Dialog
      open
      onOpenChange={opened(props.onClose)}
      autoFocus={props.still !== true}
      tone="danger"
      icon="trash"
      title={t("pr.grp.delete.title", { name: group.name })}
      body={plural("pr.grp.delete.body", group.count)}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="delete" kind="danger" loading={change.status === "busy"} onClick={remove}>
          {t("pr.grp.delete.action")}
        </Button>,
      ]}
    >
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
