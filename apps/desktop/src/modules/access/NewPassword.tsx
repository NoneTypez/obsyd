import { Navigate, useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";
import { useAccessFlow } from "./AccessFlow";
import { AuthCard, AuthText } from "./AuthCard";
import { PasswordPair } from "./PasswordPair";
import { usePasswordForm } from "./password-form";

/** AC-07: the new master password, then the core signs in with the typed key and issues a new one (ADR 0031). */
export function NewPassword() {
  const { t } = useT();
  const navigate = useNavigate();
  const vault = useService("vault");
  const flow = useAccessFlow();
  const form = usePasswordForm(useService("dev")?.access);
  if (flow.typedKey === "" && !flow.keyRefused && !flow.recoveryKey)
    return <Navigate to="/access/forgot" replace />;

  const submit = async () => {
    if (!vault || !form.ready) return;
    form.start();
    try {
      const issued = await vault.recover(flow.typedKey, form.password);
      flow.issue(issued.value);
      navigate("/access/new-key", { replace: true });
    } catch (error) {
      form.refused(error);
      // One wording for a typo, a foreign key and a vault that never had a key.
      if (error === "WrongRecoveryKey" || error === "NoRecoveryKey") {
        flow.refuseKey();
        navigate("/access/forgot", { replace: true });
      }
    }
  };

  return (
    <AuthCard>
      <AuthText title={t("access.newPassword.title")} lead={t("access.newPassword.lead")} />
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
          {t("common.button.continue")}
        </Button>
      </div>
    </AuthCard>
  );
}
