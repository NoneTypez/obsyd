import { useEffect, useId } from "react";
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
  /** The button that opened the dialog: the focus goes back to it. */
  returnFocus?: (() => HTMLElement | null | undefined) | undefined;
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

/** The hash of the sent transaction (shortened, whole in its tooltip) and the amount as it was typed. */
function SentFigures(props: { hash: string; amount: string; asset: string }) {
  const { t } = useT();
  return (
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
  );
}

/** «Close» after the transfer; «Cancel» and «Sign and send» before it (busy while the core signs). */
function SendFooter(props: {
  id: string;
  sent: boolean;
  signing: boolean;
  ready: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  if (props.sent) {
    return (
      <Button id={`${props.id}-close`} kind="primary" onClick={props.onClose}>
        {t("common.button.close")}
      </Button>
    );
  }
  return (
    <>
      <Button kind="ghost" onClick={props.onClose} disabled={props.signing}>
        {t("common.button.cancel")}
      </Button>
      <Button
        kind="primary"
        type="submit"
        form={props.id}
        disabled={!props.ready && !props.signing}
        loading={props.signing}
      >
        {props.signing ? t("wl.send.signing") : t("wl.send.action")}
      </Button>
    </>
  );
}

function Connected(props: SendDialogProps & { service: TransferService }) {
  const { t } = useT();
  const id = useId();
  const wallets = useService("wallets");
  const flow = useSend(props.service, wallets, props.row.id, props.start);
  useReadyHold(flow.assets === null);
  const { phase, signing } = flow;
  const sent = phase.kind === "sent" ? phase : null;
  const close = () => {
    if (sent) props.onSent?.();
    props.onClose();
  };
  const moving = props.start === undefined;
  useEffect(() => {
    if (!sent || !moving) return;
    // The focused «Sign and send» is gone; after the dialog settled its focus, «Close» takes it.
    const frame = requestAnimationFrame(() => document.getElementById(`${id}-close`)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [sent, moving, id]);
  // One dialog from the form to the result, so the focus returns to «Send» of the panel when it closes.
  return (
    <Dialog
      open
      // The core cannot be stopped mid-signature: closing then would hide a transfer that is being sent.
      onOpenChange={(open) => !open && !signing && close()}
      size={sent ? "sm" : "md"}
      icon={sent ? "check" : "send"}
      title={t(sent ? "wl.send.done.title" : "wl.send.title")}
      body=""
      autoFocus={moving}
      {...(props.returnFocus ? { returnFocus: props.returnFocus } : {})}
      footer={
        <SendFooter
          id={id}
          sent={sent !== null}
          signing={signing}
          ready={flow.ready}
          onClose={close}
        />
      }
    >
      {sent ? (
        <SentFigures {...sent} />
      ) : (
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
      )}
    </Dialog>
  );
}
