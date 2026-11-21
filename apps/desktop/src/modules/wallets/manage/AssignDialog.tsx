import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilesService } from "../../../core/profiles-service";
import type { WalletRow, WalletsService } from "../../../core/wallets-service";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { useReadyHold } from "../../../ui/ReadySignal";
import { SelectMenu } from "../../../ui/SelectMenu";
import { conflictText } from "./assign-text";
import styles from "./Manage.module.css";
import { Failed, namesOf } from "./ManageParts";
import { POOL, useAssign } from "./use-assign";

/**
 * «Assign to profile» (WL-06, W05): the wallets go to one profile or back to the pool. A profile holds one wallet
 * per network: the core checks it in one transaction, and its refusal names the profile and the network and keeps
 * «Assign» off until another choice. The list is read again after a change.
 */
export function AssignDialog(props: {
  wallets: WalletsService | undefined;
  profiles: ProfilesService | undefined;
  rows: readonly WalletRow[];
  walletIds: string[];
  /** A reference state keeps the focus off the controls for the still shot. */
  still?: boolean;
  /** A reference state opens on the core's refusal. */
  refused?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const flow = useAssign({
    wallets: props.wallets,
    profilesService: props.profiles,
    rows: props.rows,
    walletIds: props.walletIds,
    refused: props.refused,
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
      <div className={cls(styles.target)}>
        <SelectMenu
          id="assign-profile"
          label={t("wl.asg.profile")}
          value={flow.choice}
          options={options}
          onChange={flow.choose}
        />
      </div>
      {flow.conflict ? <Banner tone="bad">{conflictText(t, name, flow.conflict)}</Banner> : null}
      {flow.status.kind === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
