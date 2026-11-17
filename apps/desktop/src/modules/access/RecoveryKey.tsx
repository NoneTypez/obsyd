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
 * AC-03: the recovery key, shown once. Without a key just issued the screen is not shown at all, so opening it
 * again shows nothing. «Continue» opens after «I have saved the key» and makes the core forget the key.
 */
export function RecoveryKey() {
  const { t } = useT();
  const vault = useService("vault");
  const flow = useAccessFlow();
  const [saved, setSaved] = useState(useService("dev")?.access?.confirmed ?? false);
  const key = flow.recoveryKey;
  if (!key) return <Navigate to="/" replace />;

  const finish = () => {
    vault?.forgetRecoveryKey().catch(() => undefined);
    flow.finish();
  };

  return (
    <AuthCard step={2}>
      <AuthText title={t("access.recovery.title")} lead={t("access.recovery.lead")} />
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
