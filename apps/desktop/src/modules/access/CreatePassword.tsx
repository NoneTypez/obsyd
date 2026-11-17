import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";
import { useAccessFlow } from "./AccessFlow";
import { AuthCard, AuthText } from "./AuthCard";
import { PasswordPair } from "./PasswordPair";
import { usePasswordForm } from "./password-form";

/** AC-02: the master password. It goes to the core only; the core answers with the recovery key (ADR 0030). */
export function CreatePassword() {
  const { t } = useT();
  const navigate = useNavigate();
  const vault = useService("vault");
  const flow = useAccessFlow();
  const form = usePasswordForm(useService("dev")?.access);

  const submit = async () => {
    if (!vault || !form.ready) return;
    form.start();
    try {
      const issued = await vault.createVault(form.password);
      flow.issue(issued.value);
      navigate("/access/recovery-key");
    } catch (error) {
      form.refused(error);
    }
  };

  return (
    <AuthCard step={1} back="/access/welcome">
      <AuthText title={t("access.password.title")} lead={t("access.password.lead")} />
      <PasswordPair form={form} />
      <div className={cls(styles.actions)}>
        <Button
          kind="primary"
          size="lg"
          block
          disabled={!form.ready}
          loading={form.loading}
          onClick={submit}
        >
          {t(form.loading ? "access.password.loading" : "access.password.submit")}
        </Button>
      </div>
    </AuthCard>
  );
}
