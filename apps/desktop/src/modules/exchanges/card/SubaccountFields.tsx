import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import { PasswordField } from "../../../ui/PasswordField";
import { TextField } from "../../../ui/TextField";
import styles from "./Card.module.css";
import type { SubForm, SubMode } from "./sub-state";

type Edit = (field: keyof SubForm, value: string) => void;

/** The label and the UID side by side, as the reference draws them; only for a new sub-account. */
function Names(props: { form: SubForm; busy: boolean; onEdit: Edit }) {
  const { t } = useT();
  const { form, onEdit } = props;
  return (
    <div className={cls(styles.pair)}>
      <TextField
        id="aa-label"
        label={t("ex.conn.label")}
        value={form.label}
        onChange={(e) => onEdit("label", e.target.value)}
      />
      <TextField
        id="aa-uid"
        label={t("ex.acc.col.uid")}
        mono
        autoComplete="off"
        spellCheck={false}
        disabled={props.busy}
        value={form.uid}
        onChange={(e) => onEdit("uid", e.target.value)}
      />
    </div>
  );
}

/** The fields of the dialog; the key fields rest while the core checks. */
export function SubaccountFields(props: {
  mode: SubMode;
  form: SubForm;
  passphrase: boolean;
  busy: boolean;
  onEdit: Edit;
}) {
  const { t } = useT();
  const { form, busy, onEdit } = props;
  return (
    <div className={cls(styles.form)}>
      {props.mode === "add" ? <Names form={form} busy={busy} onEdit={onEdit} /> : null}
      <TextField
        id="aa-key"
        label={t("ex.conn.key")}
        mono
        autoComplete="off"
        spellCheck={false}
        disabled={busy}
        value={form.apiKey}
        onChange={(e) => onEdit("apiKey", e.target.value)}
      />
      <PasswordField
        id="aa-secret"
        label={t("ex.conn.secret")}
        autoComplete="off"
        disabled={busy}
        value={form.apiSecret}
        onChange={(e) => onEdit("apiSecret", e.target.value)}
      />
      {props.passphrase ? (
        <PasswordField
          id="aa-pass"
          label={t("ex.conn.pass")}
          hint={t("ex.conn.passHint")}
          autoComplete="off"
          disabled={busy}
          value={form.passphrase}
          onChange={(e) => onEdit("passphrase", e.target.value)}
        />
      ) : null}
    </div>
  );
}
