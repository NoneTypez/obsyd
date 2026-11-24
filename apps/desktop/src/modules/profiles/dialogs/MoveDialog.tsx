import { useState } from "react";
import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfileGroups, ProfilesService } from "../../../core/profiles-service";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Radio, RadioGroup } from "../../../ui/Radio";
import { Failed } from "./Failed";
import { useChange } from "./use-change";

// The value of «No group» among the choices.
const NONE = "";

/**
 * «Move to group» (PR-05, P02): the selected profiles go to one group (with its count) or to none, all or none of
 * them. The first group stands chosen, as the reference shows it.
 */
export function MoveDialog(props: {
  service: ProfilesService | undefined;
  groups: ProfileGroups | undefined;
  profileIds: string[];
  still?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, plural, lang } = useT();
  const groups = props.groups?.groups ?? [];
  // The first group stands chosen until the person picks, also when the panel is read after the dialog opened.
  const [picked, setChoice] = useState<string | undefined>(undefined);
  const choice = picked ?? groups[0]?.id ?? NONE;
  const change = useChange();
  const { service, profileIds } = props;
  const move = () => {
    if (service) void change.run(() => service.move(profileIds, choice || null), props.onDone);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      icon="folder"
      title={t("pr.move.title")}
      body={plural("pr.move.body", profileIds.length)}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="move" kind="primary" loading={change.status === "busy"} onClick={move}>
          {t("pr.move.action")}
        </Button>,
      ]}
    >
      <RadioGroup
        name="move-group"
        label={t("pr.move.title")}
        labelHidden
        value={choice}
        onChange={setChoice}
      >
        <Radio value={NONE} label={t("pr.f.noGroup")} />
        {groups.map((group) => (
          <Radio
            key={group.id}
            value={group.id}
            label={group.name}
            aside={formatNumber(lang, group.count)}
          />
        ))}
      </RadioGroup>
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
