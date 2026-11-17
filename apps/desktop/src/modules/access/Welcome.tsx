import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";
import { AuthCard, AuthText } from "./AuthCard";

/** AC-01: the first start. Create a vault, or restore one from a backup (A03). */
export function Welcome() {
  const { t } = useT();
  const navigate = useNavigate();
  return (
    <AuthCard>
      <AuthText title={t("access.welcome.title")} lead={t("access.welcome.lead")} />
      <div className={cls(styles.actions)}>
        <Button kind="primary" size="lg" block onClick={() => navigate("/access/create-password")}>
          {t("access.welcome.create")}
        </Button>
        <Button size="lg" block onClick={() => navigate("/access/restore-backup")}>
          {t("access.welcome.restore")}
        </Button>
      </div>
    </AuthCard>
  );
}
