import { useEffect, useId } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { TransferOptions } from "../../../core/transfers-service";
import { cls } from "../../../ui/cls";
import { Radio, RadioGroup } from "../../../ui/Radio";
import { SelectMenu } from "../../../ui/SelectMenu";
import { TextField } from "../../../ui/TextField";
import { tokenLabel } from "../../../ui/transfer/transfer-state";
import styles from "./Batch.module.css";
import { type ConfigForm, useDepositOptions } from "./config-form";

interface ColumnProps {
  id: string;
  form: ConfigForm;
  set: (change: Partial<ConfigForm>) => void;
}

function Pick(props: {
  id: string;
  label: string;
  value: string;
  list: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <SelectMenu
      id={props.id}
      label={props.label}
      value={props.value}
      options={props.list.map(([value, label]) => ({ value, label }))}
      onChange={props.onChange}
    />
  );
}

/** The chosen wallets, the asset, the amount rule and the amount; and the exchange (ours, Q82). */
function WalletsColumn(props: ColumnProps & { options: TransferOptions | null; count: number }) {
  const { t, plural } = useT();
  const { id, form, set, options } = props;
  const token = options?.tokens.find((x) => x.key === form.token) ?? options?.tokens[0];
  const tokens = (options?.tokens ?? []).map((x): [string, string] => [x.key, tokenLabel(x)]);
  const rules: [string, string][] = [
    ["fixed", t("wl.batch.rule.fixed")],
    ["all", t("wl.batch.rule.all")],
  ];
  const exchanges = (options?.exchanges ?? []).map((e): [string, string] => [e.id, e.name]);
  return (
    <section className={cls(styles.form)}>
      <div className={cls(styles.field)}>
        <span className={cls(styles.label)}>{t("wl.batch.source")}</span>
        <p className={cls(styles.text)}>{plural("wl.batch.sources", props.count)}</p>
      </div>
      <Pick
        id={`${id}-asset`}
        label={t("wl.batch.asset")}
        value={token?.key ?? ""}
        list={tokens}
        onChange={(v) => set({ token: v })}
      />
      <Pick
        id={`${id}-rule`}
        label={t("wl.batch.rule")}
        value={form.rule}
        list={rules}
        onChange={(v) => set({ rule: v === "all" ? "all" : "fixed" })}
      />
      <TextField
        id={`${id}-amount`}
        label={t("wl.send.amount")}
        mono
        disabled={form.rule === "all"}
        value={form.amount}
        onChange={(e) => set({ amount: e.target.value })}
      />
      <Pick
        id={`${id}-exchange`}
        label={t("tx.f.exchange")}
        value={form.exchange}
        list={exchanges}
        onChange={(v) => set({ exchange: v, token: null })}
      />
    </section>
  );
}

/** Each wallet's own exchange address («One address for all» waits for the design freeze, Q82), and the limits. */
function RecipientsColumn(props: ColumnProps) {
  const { t } = useT();
  const { id, form, set } = props;
  return (
    <section className={cls(styles.form)}>
      <RadioGroup name={`${id}-to`} label={t("wl.batch.recipient")} value="own">
        <Radio value="own" label={t("wl.batch.recipient.own")} />
        <Radio value="single" label={t("wl.batch.recipient.single")} disabled />
      </RadioGroup>
      <div className={cls(styles.field)}>
        <span className={cls(styles.label)}>{t("wl.batch.limits")}</span>
        <div className={cls(styles.pair)}>
          <TextField
            id={`${id}-max`}
            label={t("wl.batch.limit.max")}
            mono
            value={form.maxUsd}
            onChange={(e) => set({ maxUsd: e.target.value })}
          />
          <TextField
            id={`${id}-ops`}
            label={t("wl.batch.limit.ops")}
            mono
            value={form.maxOperations}
            onChange={(e) => set({ maxOperations: e.target.value })}
          />
        </div>
        <p className={cls(styles.hint)}>{t("wl.batch.limit.hint")}</p>
      </div>
    </section>
  );
}

/**
 * «Setup» (prototype batch `config`): a deposit of the chosen wallets to their own addresses on an exchange. The
 * first token the core offers is taken until the person chooses one.
 */
export function ConfigStep(props: {
  walletIds: string[] | null;
  form: ConfigForm;
  onChange: (form: ConfigForm) => void;
}) {
  const id = useId();
  const { form, onChange } = props;
  const options = useDepositOptions(form.exchange, props.walletIds);
  const first = options?.tokens[0]?.key;
  useEffect(() => {
    if (form.token === null && first !== undefined) onChange({ ...form, token: first });
  }, [form, first, onChange]);
  const set = (change: Partial<ConfigForm>) => onChange({ ...form, ...change });
  const count = props.walletIds?.length ?? options?.wallets ?? 0;
  return (
    <div className={cls(styles.split)}>
      <WalletsColumn id={id} form={form} set={set} options={options} count={count} />
      <RecipientsColumn id={id} form={form} set={set} />
    </div>
  );
}
