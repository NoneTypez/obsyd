import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { TextField } from "../../ui/TextField";
import styles from "./Access.module.css";
import { useAccessFlow } from "./AccessFlow";
import { AuthCard, AuthText } from "./AuthCard";
import { WipeDialog } from "./WipeDialog";

/**
 * AC-06: the recovery key. The key is only held on the screen and sent with the new password on the next one;
 * a key the core refuses brings the person back here with the one error and the key still typed (ADR 0031).
 */
export function Forgot() {
  const { t } = useT();
  const navigate = useNavigate();
  const flow = useAccessFlow();
  const empty = flow.typedKey.trim() === "";
  return (
    <AuthCard back="/access/unlock">
      <AuthText title={t("access.forgot.title")} lead={t("access.forgot.lead")} />
      <div className={cls(styles.form)}>
        <TextField
          id="access-key"
          mono
          label={t("access.forgot.field")}
          placeholder={t("access.forgot.placeholder")}
          value={flow.typedKey}
          error={flow.keyRefused ? t("access.forgot.error") : undefined}
          onChange={(event) => flow.setTypedKey(event.target.value)}
        />
      </div>
      <div className={cls(styles.actions)}>
        <Button
          kind="primary"
          size="lg"
          block
          disabled={empty && !flow.keyRefused}
          onClick={() => navigate("/access/new-password")}
        >
          {t("common.button.continue")}
        </Button>
        <WipeDialog
          trigger={
            <Button kind="ghost" block>
              {t("access.forgot.lost")}
            </Button>
          }
        />
      </div>
    </AuthCard>
  );
}
