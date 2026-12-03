import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { PasswordField } from "../../ui/PasswordField";
import { PasswordRules } from "../../ui/PasswordRules";
import styles from "./Access.module.css";
import { Strength } from "./PasswordHints";
import type { PasswordForm } from "./password-form";

/** The password, its strength and rules, and the repeat (AC-02). */
export function PasswordPair(props: { form: PasswordForm }) {
  const { t } = useT();
  const { form } = props;
  return (
    <div className={cls(styles.form)}>
      <PasswordField
        id="access-password"
        label={t("access.password.field")}
        value={form.password}
        disabled={form.loading}
        error={form.tooShort ? t("access.password.error.short") : undefined}
        onChange={(event) => form.setPassword(event.target.value)}
        onBlur={form.leaveFirst}
      />
      <Strength password={form.password} />
      <PasswordRules password={form.password} />
      <PasswordField
        id="access-repeat"
        label={t("access.password.repeat")}
        value={form.repeat}
        disabled={form.loading}
        error={form.mismatch ? t("access.password.error.mismatch") : undefined}
        onChange={(event) => form.setRepeat(event.target.value)}
        onBlur={form.leaveRepeat}
      />
    </div>
  );
}
