import { useState } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProfilePage, ProfilesService } from "../../../../core/profiles-service";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";
import { Failed } from "../../dialogs/Failed";
import { NONE, ProfileFields, type ProfileFieldValues } from "../../dialogs/ProfileFields";
import { useChange } from "../../dialogs/use-change";
import type { ProfileSummaryData } from "../use-profile-page";

/** The proxy as the select names it until P05: `scheme://host:port`. */
function proxyLabel(proxy: ProfilePage["proxy"]): string | undefined {
  return proxy ? `${proxy.scheme}://${proxy.host}:${proxy.port}` : undefined;
}

/**
 * «Edit profile» (PR-02, P04): the form of «New profile» filled with the profile — name, group, note; the proxy is
 * shown and changed with P05. An empty name is refused under the field before the core is asked.
 */
export function EditProfileDialog(props: {
  service: ProfilesService | undefined;
  summary: ProfileSummaryData;
  page: ProfilePage;
  still: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { row, groups } = props.summary;
  const [fields, setFields] = useState<ProfileFieldValues>({
    name: row.name,
    group: row.groupId ?? NONE,
    notes: props.page.notes,
  });
  const [nameError, setNameError] = useState(false);
  const change = useChange();
  const set = (next: Partial<ProfileFieldValues>) => {
    setFields((old) => ({ ...old, ...next }));
    if (next.name !== undefined) setNameError(false);
  };
  const save = () => {
    const { service } = props;
    if (!fields.name.trim()) return setNameError(true);
    if (!service) return;
    const edit = {
      profileId: row.id,
      name: fields.name,
      groupId: fields.group || null,
      notes: fields.notes,
    };
    const empty = (error: unknown) => error === "NameEmpty" && setNameError(true) === undefined;
    void change.run(() => service.update(edit), props.onDone, empty);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={!props.still}
      icon="edit"
      title={t("pr.dlg.edit.title")}
      body=""
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="save" kind="primary" loading={change.status === "busy"} onClick={save}>
          {t("common.button.save")}
        </Button>,
      ]}
    >
      <ProfileFields
        fields={fields}
        set={set}
        nameError={nameError}
        groups={groups}
        proxy={proxyLabel(props.page.proxy)}
      />
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
