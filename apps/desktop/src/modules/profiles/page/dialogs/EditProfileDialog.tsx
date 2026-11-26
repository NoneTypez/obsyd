import { useState } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProfilePage, ProfilesService } from "../../../../core/profiles-service";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";
import { Failed } from "../../dialogs/Failed";
import { NONE, ProfileFields, type ProfileFieldValues } from "../../dialogs/ProfileFields";
import { useChange } from "../../dialogs/use-change";
import { proxyChoices, useProxyList } from "../../dialogs/use-proxy-list";
import type { ProfileSummaryData } from "../use-profile-page";

/**
 * «Edit profile» (PR-02, P04): the form of «New profile» filled with the profile — name, group, proxy (P05), note. An
 * empty name is refused under the field before the core is asked.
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
    proxy: props.page.proxy?.id ?? NONE,
    notes: props.page.notes,
  });
  const proxies = proxyChoices(useProxyList(), props.page.proxy);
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
      proxyId: fields.proxy || null,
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
        proxies={proxies}
      />
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
