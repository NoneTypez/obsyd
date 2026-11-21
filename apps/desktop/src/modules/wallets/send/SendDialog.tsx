import { useId } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import type { TransferService } from "../../../core/transfer-service";
import type { WalletRow } from "../../../core/wallets-service";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { KeyValue } from "../../../ui/KeyValue";
import { useReadyHold } from "../../../ui/ReadySignal";
import { shortAddress } from "../wallets-view";
import styles from "./Send.module.css";
import { SendForm } from "./SendForm";
import type { SendStart } from "./send-state";
import { useSend } from "./use-send";

export interface SendDialogProps {
  row: WalletRow;
  /** A reference state (the stub core): its fields and step; the focus stays off the controls. */
  start?: SendStart | undefined;
  onClose: () => void;
  /** After a transfer the network took (the list may read the balances again). */
  onSent?: (() => void) | undefined;
}

/**
 * «Send» (WL-09, W07, ADR 0052): the wallet's held assets, the recipient and the amount; the core quotes the fee,
 * then signs the transfer inside a run of one action and the sidecar sends it. Without the `transfer` service it
 * shows nothing.
 */
export function SendDialog(props: SendDialogProps) {
  const service = useService("transfer");
  return service ? <Connected {...props} service={service} /> : null;
}

function Sent(props: {
  hash: string;
  amount: string;
  asset: string;
  onClose: () => void;
  still: boolean;
}) {
  const { t } = useT();
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && props.onClose()}
      icon="check"
      title={t("wl.send.done.title")}
      body=""
      autoFocus={!props.still}
      footer={
        <Button kind="primary" onClick={props.onClose}>
          {t("common.button.close")}
        </Button>
      }
    >
      <KeyValue
        rows={[
          {
            key: t("wl.send.done.hash"),
            value: (
              <span className={styles.hash} title={props.hash}>
                {shortAddress(props.hash)}
              </span>
            ),
          },
          { key: t("wl.send.amount"), value: `${props.amount} ${props.asset}` },
        ]}
      />
    </Dialog>
  );
}

function Connected(props: SendDialogProps & { service: TransferService }) {
  const { t } = useT();
  const id = useId();
  const wallets = useService("wallets");
  const flow = useSend(props.service, wallets, props.row.id, props.start);
  useReadyHold(flow.assets === null);
  const { phase, signing } = flow;
  if (phase.kind === "sent") {
    const close = () => {
      props.onSent?.();
      props.onClose();
    };
    return <Sent {...phase} onClose={close} still={props.start !== undefined} />;
  }
  return (
    <Dialog
      open
      // The core cannot be stopped mid-signature: closing then would hide a transfer that is being sent.
      onOpenChange={(open) => !open && !signing && props.onClose()}
      size="md"
      icon="send"
      title={t("wl.send.title")}
      body=""
      autoFocus={props.start === undefined}
      footer={
        <>
          <Button kind="ghost" onClick={props.onClose} disabled={signing}>
            {t("common.button.cancel")}
          </Button>
          <Button
            kind="primary"
            type="submit"
            form={id}
            disabled={!flow.ready && !signing}
            loading={signing}
          >
            {signing ? t("wl.send.signing") : t("wl.send.action")}
          </Button>
        </>
      }
    >
      <SendForm
        id={id}
        from={{ id: props.row.id, label: props.row.label || shortAddress(props.row.address) }}
        assets={flow.assets ?? []}
        fields={flow.fields}
        quote={flow.quote}
        phase={phase}
        onEdit={flow.edit}
        onSubmit={flow.submit}
      />
    </Dialog>
  );
}
