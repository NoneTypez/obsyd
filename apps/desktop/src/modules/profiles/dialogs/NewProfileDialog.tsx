import { useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfileGroups, ProfilesService } from "../../../core/profiles-service";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Failed } from "./Failed";
import { type ProfileFieldValues as Fields, NONE, ProfileFields } from "./ProfileFields";
import { useChange } from "./use-change";
import { proxyChoices, useProxyList } from "./use-proxy-list";

/**
 * «New profile» (PR-03, P02): a name, a group, a proxy of the vault or none (P05), a note. An empty name is refused
 * under the field before the core is asked (and when the core refuses it).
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
  const [fields, setFields] = useState<Fields>({ name: "", group: NONE, proxy: NONE, notes: "" });
  const proxies = proxyChoices(useProxyList());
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
    const request = {
      name: fields.name,
      groupId: fields.group || null,
      proxyId: fields.proxy || null,
      notes: fields.notes,
    };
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
      <ProfileFields
        fields={fields}
        set={set}
        nameError={nameError}
        groups={props.groups?.groups}
        proxies={proxies}
      />
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
