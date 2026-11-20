import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { chainOf } from "../../../ui/brand/chains";
import { Logo } from "../../../ui/brand/Logo";
import { Checkbox } from "../../../ui/Checkbox";
import { cls } from "../../../ui/cls";
import { Field } from "../../../ui/Field";
import { KeyValue } from "../../../ui/KeyValue";
import { SelectMenu } from "../../../ui/SelectMenu";
import { TextField } from "../../../ui/TextField";
import styles from "./Generate.module.css";
import { countOf, type GenerateForm, toggle } from "./generate-state";

/**
 * The first step: the networks the core offers, the count per network and the place. Profiles come with the
 * assignment of W05 (Q57): the option is shown, not chosen.
 */
export function GenerateConfig(props: {
  networks: string[];
  form: GenerateForm;
  onForm: (form: GenerateForm) => void;
}) {
  const { t } = useT();
  const { form, networks } = props;
  return (
    <div className={cls(styles.form)}>
      <Field id="gen-networks" label={t("wl.gen.networks")} labelAs="text">
        <div className={cls(styles.checks)}>
          {networks.map((chain) => (
            <Checkbox
              key={chain}
              id={`gen-net-${chain}`}
              label={chainOf(chain).label}
              checked={form.chains.includes(chain)}
              onChange={(on) =>
                props.onForm({ ...form, chains: toggle(form.chains, chain, on, networks) })
              }
            />
          ))}
        </div>
      </Field>
      <TextField
        id="gen-count"
        label={t("wl.gen.count")}
        mono
        inputMode="numeric"
        value={form.count}
        onChange={(event) => props.onForm({ ...form, count: event.target.value })}
      />
      <div className={cls(styles.target)}>
        <SelectMenu
          id="gen-target"
          label={t("wl.gen.target")}
          value="pool"
          options={[
            { value: "pool", label: t("wl.gen.target.pool") },
            { value: "profiles", label: t("wl.gen.target.profiles"), disabled: true },
          ]}
          onChange={() => undefined}
        />
      </div>
    </div>
  );
}

/** The second step: each chosen network with its logo and count. */
export function GeneratePreview(props: { form: GenerateForm }) {
  const { lang } = useT();
  const count = formatNumber(lang, countOf(props.form.count) ?? 0);
  const rows = props.form.chains.map((key) => {
    const chain = chainOf(key);
    const term = (
      <span key={key} className={cls(styles.cell)}>
        {chain.logo ? <Logo name={chain.logo} /> : null}
        <span>{chain.label}</span>
      </span>
    );
    return { key, term, value: count };
  });
  return <KeyValue rows={rows} />;
}
