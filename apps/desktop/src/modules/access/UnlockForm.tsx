import { useState } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PasswordField } from "../../ui/PasswordField";
import styles from "./Access.module.css";
import { useReturnTo } from "./LockWatcher";

/**
 * The master password field and the two buttons of the unlock and auto-lock screens. A wrong password and a damaged
 * envelope get the same words (the core cannot tell them apart either); other failures only stop the spinner.
 */
export function UnlockForm() {
  const { t } = useT();
  const navigate = useNavigate();
  const vault = useService("vault");
  const preset = useService("dev")?.access;
  const returnTo = useReturnTo();
  const [password, setPassword] = useState(preset?.password ?? "");
  const [loading, setLoading] = useState(preset?.loading ?? false);
  const [refused, setRefused] = useState(preset?.unlockError ?? false);

  const submit = async () => {
    if (!vault || password === "" || loading) return;
    setLoading(true);
    try {
      await vault.unlock(password);
      setPassword("");
      navigate(returnTo.take(), { replace: true });
    } catch (error) {
      setLoading(false);
      setRefused(error === "WrongPassword" || error === "Corrupt");
    }
  };

  return (
    <>
      <div className={cls(styles.form)}>
        <PasswordField
          id="access-unlock"
          label={t("access.unlock.field")}
          value={password}
          disabled={loading}
          error={refused ? t("access.unlock.error") : undefined}
          onChange={(event) => {
            setPassword(event.target.value);
            setRefused(false);
          }}
          onKeyDown={(event) => event.key === "Enter" && submit()}
        />
      </div>
      <div className={cls(styles.actions)}>
        <Button kind="primary" size="lg" block loading={loading} onClick={submit}>
          {t(loading ? "access.unlock.loading" : "access.unlock.submit")}
        </Button>
        <Button kind="ghost" block onClick={() => navigate("/access/forgot")}>
          {t("access.unlock.forgot")}
        </Button>
      </div>
    </>
  );
}
