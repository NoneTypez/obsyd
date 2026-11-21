import { useT } from "../../../core/i18n/I18nProvider";
import { Banner } from "../../../ui/Banner";
import { KeyValue } from "../../../ui/KeyValue";
import { SelectMenu } from "../../../ui/SelectMenu";
import { TextField } from "../../../ui/TextField";
import styles from "./Send.module.css";
import {
  addressInvalid,
  feeText,
  type QuoteState,
  refusalKey,
  type SendAsset,
  type SendFields,
  type SendPhase,
  totalText,
} from "./send-state";

export interface SendFormProps {
  id: string;
  from: { id: string; label: string };
  assets: SendAsset[];
  fields: SendFields;
  quote: QuoteState;
  phase: SendPhase;
  onEdit: (name: keyof SendFields, value: string) => void;
  onSubmit: () => void;
}

/** The fee and the total once the core quoted them, «—» before. */
function Figures(props: { quote: QuoteState; fields: SendFields; asset: SendAsset | undefined }) {
  const { t, lang } = useT();
  const { quote } = props;
  const ready = quote.kind === "ready" ? quote.quote : null;
  return (
    <KeyValue
      rows={[
        { key: t("wl.send.fee"), value: ready ? feeText(lang, ready) : t("lg.none") },
        {
          key: t("wl.send.total"),
          value: ready
            ? totalText(lang, ready, props.fields.amount, props.asset?.asset ?? "")
            : t("lg.none"),
        },
      ]}
    />
  );
}

/** «Send» (WL-09): from, recipient, asset and amount, then the fee and the total; a refusal under them. */
export function SendForm(props: SendFormProps) {
  const { t } = useT();
  const { id, fields, phase, quote } = props;
  const signing = phase.kind === "signing";
  const asset = props.assets.find((option) => option.value === fields.asset);
  const failure =
    phase.kind === "refused" ? phase.error : quote.kind === "failed" ? quote.error : null;
  return (
    <form
      id={id}
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <div className={styles.select}>
        <SelectMenu
          id={`${id}-from`}
          label={t("wl.send.from")}
          value={props.from.id}
          options={[{ value: props.from.id, label: props.from.label }]}
          onChange={() => undefined}
        />
      </div>
      <TextField
        id={`${id}-to`}
        label={t("wl.send.to")}
        mono
        value={fields.to}
        error={addressInvalid(fields.to) ? t("wl.send.error") : undefined}
        disabled={signing}
        onChange={(event) => props.onEdit("to", event.target.value)}
      />
      <div className={styles.pair}>
        <div className={styles.select}>
          <SelectMenu
            id={`${id}-asset`}
            label={t("wl.send.asset")}
            value={fields.asset}
            options={props.assets.map(({ value, label }) => ({ value, label }))}
            onChange={(value) => props.onEdit("asset", value)}
          />
        </div>
        <TextField
          id={`${id}-amount`}
          label={t("wl.send.amount")}
          mono
          inputMode="decimal"
          value={fields.amount}
          disabled={signing}
          onChange={(event) => props.onEdit("amount", event.target.value)}
        />
      </div>
      <Figures quote={quote} fields={fields} asset={asset} />
      {failure !== null ? <Banner tone="bad">{t(refusalKey(failure))}</Banner> : null}
    </form>
  );
}
