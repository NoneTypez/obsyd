import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilesService } from "../../../core/profiles-service";
import type { WalletRow, WalletsService } from "../../../core/wallets-service";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { useReadyHold } from "../../../ui/ReadySignal";
import { SelectMenu } from "../../../ui/SelectMenu";
import { conflictText } from "./assign-text";
import { Failed, namesOf } from "./ManageParts";
import { POOL, useAssign } from "./use-assign";

/**
 * «Assign to profile» (WL-06, W05): the wallets go to one profile or back to the pool. A profile holds one wallet
 * per network: a choice that breaks it names the profile and the network and keeps «Assign» off; the core checks
 * it again in one transaction. The list is read again after a change.
 */
export function AssignDialog(props: {
  wallets: WalletsService | undefined;
  profiles: ProfilesService | undefined;
  rows: readonly WalletRow[];
  walletIds: string[];
  /** A reference state keeps the focus off the controls for the still shot. */
  still?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const flow = useAssign({
    wallets: props.wallets,
    profilesService: props.profiles,
    rows: props.rows,
    walletIds: props.walletIds,
    onDone: () => {
      props.onDone();
      props.onClose();
    },
  });
  useReadyHold(flow.profiles === null);
  const options = [
    ...(flow.profiles ?? []).map((row) => ({ value: row.id, label: row.name })),
    { value: POOL, label: t("wl.pool") },
  ];
  const name = flow.profile?.name ?? "";
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      icon="profiles"
      title={t("wl.asg.title")}
      body={t("wl.asg.body", { label: namesOf(props.rows, props.walletIds) })}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="assign"
          kind="primary"
          disabled={flow.conflict !== null || flow.profiles === null}
          loading={flow.status.kind === "busy"}
          onClick={() => void flow.assign()}
        >
          {t("wl.asg.action")}
        </Button>,
      ]}
    >
      <SelectMenu
        id="assign-profile"
        label={t("wl.asg.profile")}
        value={flow.choice}
        options={options}
        onChange={flow.choose}
      />
      {flow.conflict ? <Banner tone="bad">{conflictText(t, name, flow.conflict)}</Banner> : null}
      {flow.status.kind === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
