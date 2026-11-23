import { useT } from "../../../../core/i18n/I18nProvider";
import type { OrderQuote } from "../../../../core/spot-service";
import { Radio, RadioGroup } from "../../../../ui/Radio";
import { SelectMenu } from "../../../../ui/SelectMenu";
import { TextField } from "../../../../ui/TextField";
import { availableText, type OrderFields } from "./order-state";
import styles from "./Spot.module.css";

/** «Buy» / «Sell». */
function Side(props: { fields: OrderFields; onEdit: (fields: OrderFields) => void }) {
  const { t } = useT();
  const { fields } = props;
  return (
    <RadioGroup
      name="order-side"
      label={t("ex.ord.side")}
      row
      value={fields.side}
      onChange={(side) => props.onEdit({ ...fields, side: side === "buy" ? "buy" : "sell" })}
    >
      <Radio value="buy" label={t("ex.ord.buy")} />
      <Radio value="sell" label={t("ex.ord.sell")} />
    </RadioGroup>
  );
}

/** The account, and the pair beside the side. */
export function Choices(props: {
  id: string;
  accounts: { value: string; label: string }[];
  pairs: { value: string; label: string }[];
  fields: OrderFields;
  onEdit: (fields: OrderFields) => void;
}) {
  const { t } = useT();
  const { id, fields } = props;
  return (
    <>
      <div className={styles.select}>
        <SelectMenu
          id={`${id}-account`}
          label={t("ex.wd.account")}
          value={fields.accountId}
          options={props.accounts}
          onChange={(accountId) => props.onEdit({ ...fields, accountId })}
        />
      </div>
      <div className={styles.pair}>
        <div className={styles.select}>
          <SelectMenu
            id={`${id}-pair`}
            label={t("ex.ord.pair")}
            value={fields.base}
            options={props.pairs}
            onChange={(base) => props.onEdit({ ...fields, base })}
          />
        </div>
        <Side fields={fields} onEdit={props.onEdit} />
      </div>
    </>
  );
}

/** The amount (with «Not enough on this account» under it) and the price, on «Market» the word itself. */
export function AmountPrice(props: {
  id: string;
  fields: OrderFields;
  short: OrderQuote | null;
  placing: boolean;
  onSet: (name: keyof OrderFields, value: string) => void;
}) {
  const { t, lang } = useT();
  const { id, fields, short, placing } = props;
  const limit = fields.kind === "limit";
  return (
    <div className={styles.pair}>
      <TextField
        id={`${id}-amount`}
        label={t("wl.send.amount")}
        mono
        inputMode="decimal"
        value={fields.amount}
        disabled={placing}
        error={short ? t("ex.ord.error", { amount: availableText(lang, short) }) : undefined}
        onChange={(event) => props.onSet("amount", event.target.value)}
      />
      <TextField
        id={`${id}-price`}
        label={t("ex.ord.price")}
        mono
        inputMode="decimal"
        value={limit ? fields.price : t("ex.ord.market")}
        disabled={!limit || placing}
        onChange={(event) => props.onSet("price", event.target.value)}
      />
    </div>
  );
}
