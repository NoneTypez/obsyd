import { useT } from "../../core/i18n/I18nProvider";
import { AuthCard, AuthText } from "./AuthCard";

/** The locked vault until the unlock screen arrives with task A02. */
export function UnlockPlaceholder() {
  const { t } = useT();
  return (
    <AuthCard>
      <AuthText title={t("access.unlock.title")} />
    </AuthCard>
  );
}
