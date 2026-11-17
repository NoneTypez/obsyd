import { useState } from "react";
import { Navigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Banner } from "../../ui/Banner";
import { Button } from "../../ui/Button";
import { Checkbox } from "../../ui/Checkbox";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";
import { useAccessFlow } from "./AccessFlow";
import { AuthCard, AuthText } from "./AuthCard";
import { KeyActions } from "./KeyActions";

/**
 * AC-03 (and AC-08 after signing in with a key, `kind="replaced"`): the recovery key, shown once. Without a key just issued the screen is not shown at all, so opening it
 * again shows nothing. «Continue» opens after «I have saved the key» and makes the core forget the key.
 */
export function RecoveryKey(props: { kind?: "first" | "replaced" }) {
  const { t } = useT();
  const vault = useService("vault");
  const flow = useAccessFlow();
  const [saved, setSaved] = useState(useService("dev")?.access?.confirmed ?? false);
  const replaced = props.kind === "replaced";
  const key = flow.recoveryKey;
  if (!key) return <Navigate to="/" replace />;

  const finish = () => {
    vault?.forgetRecoveryKey().catch(() => undefined);
    flow.finish();
  };

  return (
    <AuthCard {...(replaced ? {} : { step: 2 })}>
      <AuthText
        title={t(replaced ? "access.newKey.title" : "access.recovery.title")}
        lead={t(replaced ? "access.newKey.lead" : "access.recovery.lead")}
      />
      <p className={cls(styles.keybox)}>{key}</p>
      <KeyActions value={key} />
      <Banner>{t("access.recovery.warning")}</Banner>
      <Checkbox
        id="access-saved"
        label={t("access.recovery.confirm")}
        checked={saved}
        onChange={setSaved}
      />
      <div className={cls(styles.actions)}>
        <Button kind="primary" size="lg" block disabled={!saved} onClick={finish}>
          {t("common.button.continue")}
        </Button>
      </div>
    </AuthCard>
  );
}
