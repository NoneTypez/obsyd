import { useT } from "../../../../core/i18n/I18nProvider";
import { Banner } from "../../../../ui/Banner";
import { KeyValue } from "../../../../ui/KeyValue";
import { Radio, RadioGroup } from "../../../../ui/Radio";
import { AmountPrice, Choices } from "./OrderFields";
import {
  type OrderFields,
  type OrderPhase,
  type QuoteState,
  refusalKey,
  switchKind,
  usdText,
} from "./order-state";
import styles from "./Spot.module.css";

export interface OrderFormProps {
  id: string;
  accounts: { value: string; label: string }[];
  pairs: { value: string; label: string }[];
  fields: OrderFields;
  quote: QuoteState;
  phase: OrderPhase;
  onEdit: (fields: OrderFields) => void;
  onSubmit: () => void;
}

/** The estimated total and the fee once the core quoted them, «—» before. */
function Figures(props: { quote: QuoteState }) {
  const { t, lang } = useT();
  const ready = props.quote.kind === "ready" ? props.quote.quote : null;
  const none = t("lg.none");
  return (
    <KeyValue
      rows={[
        { key: t("ex.ord.total"), value: ready ? usdText(lang, ready.total) : none },
        { key: t("ex.sell.fee"), value: ready ? usdText(lang, ready.fee) : none },
      ]}
    />
  );
}

/** «Spot order» (EX-10): account, pair, side, type, amount and price, then the estimate; a refusal under it. */
export function OrderForm(props: OrderFormProps) {
  const { t } = useT();
  const { id, fields, quote, phase } = props;
  const placing = phase.kind === "placing";
  const short = quote.kind === "ready" && !quote.quote.enough ? quote.quote : null;
  const failure =
    phase.kind === "refused" ? phase.error : quote.kind === "failed" ? quote.error : null;
  const set = (name: keyof OrderFields, value: string) =>
    props.onEdit({ ...fields, [name]: value });
  return (
    <form
      id={id}
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <Choices
        id={id}
        accounts={props.accounts}
        pairs={props.pairs}
        fields={fields}
        onEdit={props.onEdit}
      />
      <RadioGroup
        name="order-type"
        label={t("ex.ord.type")}
        row
        value={fields.kind}
        onChange={(kind) => props.onEdit(switchKind(fields, kind === "limit" ? "limit" : "market"))}
      >
        <Radio value="market" label={t("ex.ord.market")} />
        <Radio value="limit" label={t("ex.ord.limit")} />
      </RadioGroup>
      <AmountPrice id={id} fields={fields} short={short} placing={placing} onSet={set} />
      <Figures quote={quote} />
      {failure !== null ? <Banner tone="bad">{t(refusalKey(failure))}</Banner> : null}
    </form>
  );
}
