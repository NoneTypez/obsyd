import { useId, useState } from "react";
import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilesService } from "../../../core/profiles-service";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { useReadyHold } from "../../../ui/ReadySignal";
import { SumBox } from "../../../ui/Reveal";
import { TextField } from "../../../ui/TextField";
import { Failed } from "./Failed";
import { useChange } from "./use-change";
import { useDeletion } from "./use-deletion";

/**
 * «Delete» of the selected profiles (PR-06, P02), a heavy confirmation: the box says what goes with them (wallets
 * move to the pool; accounts, passwords and tokens are deleted) and the button waits for their number typed.
 */
export function DeleteProfilesDialog(props: {
  service: ProfilesService | undefined;
  profileIds: string[];
  /** The name of the one profile, for the title of a single deletion. */
  name?: string | undefined;
  still?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, plural, lang } = useT();
  const id = useId();
  const { service, profileIds } = props;
  const summary = useDeletion(service, profileIds);
  useReadyHold(summary === null && service !== undefined);
  const [typed, setTyped] = useState("");
  const change = useChange();
  const count = profileIds.length;
  const expected = String(count);
  const number = (value: number | undefined) => formatNumber(lang, value ?? 0);
  // One profile is named, as the reference `delete-one` does; several are counted.
  const who =
    count === 1 && props.name !== undefined
      ? { key: t("pr.col.profile"), value: props.name }
      : { key: t("pr.del.sum.profiles"), value: number(count) };
  const rows = [
    who,
    { key: t("pr.del.sum.wallets"), value: number(summary?.wallets) },
    { key: t("pr.del.sum.accounts"), value: number(summary?.accounts) },
    { key: t("pr.del.sum.passwords"), value: number(summary?.passwords) },
    { key: t("pr.del.sum.tokens"), value: number(summary?.tokens) },
  ];
  const remove = () => {
    if (service) void change.run(() => service.remove(profileIds), props.onDone);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      tone="danger"
      icon="trash"
      title={plural("pr.del.title", count, { name: props.name ?? "" })}
      body={t("pr.del.body")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="delete"
          kind="danger"
          disabled={typed !== expected || summary === null}
          loading={change.status === "busy"}
          onClick={remove}
        >
          {plural("pr.del.action", count)}
        </Button>,
      ]}
    >
      <SumBox rows={rows} />
      <TextField
        id={`${id}-typed`}
        label={t("pr.del.prompt", { n: expected })}
        mono
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
