import { useId } from "react";
import type { BatchRequest } from "../../core/batch-service";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import type { TransferDirection, TransfersService } from "../../core/transfers-service";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { TransferForm } from "./TransferForm";
import { type TransferStart, useTransfer } from "./use-transfer";

export interface TransferDialogProps {
  direction: TransferDirection;
  /** The exchange the dialog opens on; the person may choose another connected one. */
  exchange: string;
  /** The chosen wallets; without them, every wallet with its own deposit address on the exchange. */
  walletIds?: string[] | undefined;
  /** A reference state: what the dialog opens with; the focus stays off the controls. */
  start?: TransferStart | undefined;
  onClose: () => void;
  /** Where the focus goes on close (the button that opened the dialog). */
  returnFocus?: (() => HTMLElement | null | undefined) | undefined;
  /** «Review transfers»: the batch preview of this transfer (B01). */
  onReview?: ((request: BatchRequest) => void) | undefined;
}

/**
 * «Deposit to {exchange}» / «Withdraw from {exchange}» (EX-08, EX-09; E06, ADR 0065): every wallet sends to its
 * own deposit address (a wallet without one is left out and never gets a shared address), or the exchange pays
 * out to the own address of every wallet. The amount is one smart text the core understands. «Review transfers»
 * leads to the batch preview with the same transfer (`onReview`, B01). The exchange card opens the dialog; the
 * wallets and profiles screens will too. Without the `transfers` service it shows nothing.
 */
export function TransferDialog(props: TransferDialogProps) {
  const service = useService("transfers");
  return service ? <Connected {...props} service={service} /> : null;
}

/** The batch of what the dialog shows: the same transfer, the default limits of a batch ([[0020]]). */
function reviewOf(
  props: TransferDialogProps,
  flow: ReturnType<typeof useTransfer>,
  accountId: string | null,
): BatchRequest | null {
  if (!flow.token) return null;
  return {
    direction: props.direction,
    exchange: flow.choice.exchange,
    walletIds: props.walletIds ?? null,
    accountId: props.direction === "withdraw" ? accountId : null,
    token: flow.token.key,
    amount: flow.choice.amount,
    roll: 1,
    limits: { maxUsd: "5000", maxOperations: 1000 },
  };
}

function Connected(props: TransferDialogProps & { service: TransfersService }) {
  const { t } = useT();
  const id = useId();
  const deposit = props.direction === "deposit";
  const flow = useTransfer(
    props.service,
    props.direction,
    props.exchange,
    props.walletIds,
    props.start,
  );
  const options = flow.load.kind === "ready" ? flow.load.options : undefined;
  const name = options?.exchanges.find((e) => e.id === flow.choice.exchange)?.name ?? "";
  if (!options) return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && props.onClose()}
      size="md"
      icon={deposit ? "send" : "download"}
      title={t(deposit ? "tx.dep.title" : "tx.wd.title", { exchange: name })}
      body={t(deposit ? "tx.dep.lead" : "tx.wd.lead")}
      autoFocus={props.start === undefined}
      {...(props.returnFocus ? { returnFocus: props.returnFocus } : {})}
      footer={
        <>
          <Button kind="ghost" onClick={props.onClose}>
            {t("common.button.cancel")}
          </Button>
          <Button
            kind="primary"
            disabled={!flow.ready || flow.noRight}
            onClick={() => {
              const request = reviewOf(props, flow, options.accountId);
              if (request) props.onReview?.(request);
            }}
          >
            {t("tx.next")}
          </Button>
        </>
      }
    >
      <TransferForm id={id} direction={props.direction} options={options} flow={flow} />
    </Dialog>
  );
}
