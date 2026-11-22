import type { ConnectedExchange } from "../../core/exchanges-service";
import { useT } from "../../core/i18n/I18nProvider";
import { Banner } from "../../ui/Banner";
import { cls } from "../../ui/cls";
import { Meter } from "../../ui/Meter";
import { PasswordField } from "../../ui/PasswordField";
import { Pill } from "../../ui/Pill";
import { TextField } from "../../ui/TextField";
import { type ConnectForm, type Refusal, rightPills, rightsFound } from "./connect-state";
import styles from "./Exchanges.module.css";

/** The label, the key, the secret and (OKX, KuCoin) the passphrase; the key fields rest while the core checks. */
export function ConnectFields(props: {
  form: ConnectForm;
  passphrase: boolean;
  busy: boolean;
  onEdit: (field: keyof ConnectForm, value: string) => void;
}) {
  const { t } = useT();
  const { form, busy, onEdit } = props;
  return (
    <div className={cls(styles.form)}>
      <TextField
        id="cn-label"
        label={t("ex.conn.label")}
        value={form.label}
        onChange={(e) => onEdit("label", e.target.value)}
      />
      <TextField
        id="cn-key"
        label={t("ex.conn.key")}
        mono
        autoComplete="off"
        spellCheck={false}
        disabled={busy}
        value={form.apiKey}
        onChange={(e) => onEdit("apiKey", e.target.value)}
      />
      <PasswordField
        id="cn-secret"
        label={t("ex.conn.secret")}
        autoComplete="off"
        disabled={busy}
        value={form.apiSecret}
        onChange={(e) => onEdit("apiSecret", e.target.value)}
      />
      {props.passphrase ? (
        <PasswordField
          id="cn-pass"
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

/** The core gives no steps of a check: the bar stands where the reference draws it (Q74). */
export function Checking(props: { name: string }) {
  const { t } = useT();
  return (
    <div className={cls(styles.progress)}>
      <Meter value={52} label={t("common.progress")} stop={false} />
      <p className={cls(styles.muted)}>{t("ex.conn.checking", { name: props.name })}</p>
    </div>
  );
}

/** A good key: what the exchange reported, the rights as pills, a warning when it may withdraw. */
export function Accepted(props: { name: string; result: ConnectedExchange }) {
  const { t } = useT();
  const { rights } = props.result;
  return (
    <>
      <Banner tone="ok" title={t("ex.conn.ok.title", { name: props.name })}>
        {t("ex.conn.ok.text", { count: rightsFound(rights) })}
      </Banner>
      <div className={cls(styles.pills)}>
        {rightPills(rights).map(({ right, known }) => {
          const text = known ? t(`ex.right.${right}`) : `${t(`ex.right.${right}`)} ${t("lg.none")}`;
          return right === "withdraw" && known ? (
            <Pill key={right} kind="stopped" icon="alert">
              {text}
            </Pill>
          ) : (
            <Pill key={right}>{text}</Pill>
          );
        })}
      </div>
      {rights.withdraw === true ? <Banner>{t("ex.conn.withdrawWarn")}</Banner> : null}
    </>
  );
}

export function Refused(props: { name: string; refusal: Refusal }) {
  const { t } = useT();
  const { title, text } = props.refusal;
  const vars = { name: props.name };
  if (title && text) {
    return (
      <Banner tone="bad" title={t(title, vars)}>
        {t(text, vars)}
      </Banner>
    );
  }
  return <Banner tone="bad">{t(title ?? text ?? "wl.error.text", vars)}</Banner>;
}
