import { useId } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { SpotService } from "../../../../core/spot-service";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";
import { KeyValue } from "../../../../ui/KeyValue";
import { OrderForm } from "./OrderForm";
import {
  amountText,
  emptyFields,
  type OrderFields,
  type OrderStart,
  pairsOf,
  type QuoteState,
  USDT,
  usdText,
} from "./order-state";
import { useOrder } from "./use-order";

export interface OrderDialogProps {
  service: SpotService;
  /** The accounts of the exchange, the main one first. */
  accounts: { value: string; label: string }[];
  /** The assets of the tab: the pairs against USDT. */
  assets: string[];
  /** The asset of «Sell…» of a row; without it, the first pair. */
  asset?: string | undefined;
  start?: OrderStart | undefined;
  onClose: () => void;
  /** After an order the exchange took (the tab reads its assets again). */
  onPlaced: () => void;
}

/** The order as it went: pair, amount and the estimated total. */
function Placed(props: { fields: OrderFields; quote: QuoteState }) {
  const { t, lang } = useT();
  const { fields, quote } = props;
  return (
    <KeyValue
      rows={[
        { key: t("ex.ord.pair"), value: `${fields.base} / ${USDT}` },
        { key: t("wl.send.amount"), value: amountText(lang, fields) },
        {
          key: t("ex.ord.total"),
          value: quote.kind === "ready" ? usdText(lang, quote.quote.total) : t("lg.none"),
        },
      ]}
    />
  );
}

/**
 * «Spot order» (EX-10, E07): the core estimates the order and places it inside a run that permits exactly it.
 * A filled order reads «Order filled», one placed on the book «Order placed».
 */
export function OrderDialog(props: OrderDialogProps) {
  const { t } = useT();
  const id = useId();
  const pairs = pairsOf(props.assets);
  const initial = emptyFields(props.accounts[0]?.value ?? "", props.asset ?? pairs[0]?.value ?? "");
  const flow = useOrder(props.service, initial, props.start);
  const { phase } = flow;
  const done = phase.kind === "done" ? phase : null;
  const placing = phase.kind === "placing";
  const close = () => {
    if (done) props.onPlaced();
    props.onClose();
  };
  const footer = done ? (
    <Button kind="primary" onClick={close}>
      {t("common.button.close")}
    </Button>
  ) : (
    <>
      <Button kind="ghost" onClick={close} disabled={placing}>
        {t("common.button.cancel")}
      </Button>
      <Button
        kind="primary"
        type="submit"
        form={id}
        disabled={!flow.ready && !placing}
        loading={placing}
      >
        {t("ex.ord.action")}
      </Button>
    </>
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !placing && close()}
      size={done ? "sm" : "md"}
      icon={done ? "check" : "exchanges"}
      title={
        done ? t(done.filled ? "ex.ord.done.title" : "ex.ord.placed.title") : t("ex.ord.title")
      }
      body=""
      autoFocus={props.start === undefined}
      footer={footer}
    >
      {done ? (
        <Placed fields={flow.fields} quote={flow.quote} />
      ) : (
        <OrderForm
          id={id}
          accounts={props.accounts}
          pairs={pairs}
          fields={flow.fields}
          quote={flow.quote}
          phase={phase}
          onEdit={flow.edit}
          onSubmit={() => void flow.submit()}
        />
      )}
    </Dialog>
  );
}
