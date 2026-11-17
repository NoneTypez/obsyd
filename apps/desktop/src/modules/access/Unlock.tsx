import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { AuthCard, AuthText } from "./AuthCard";
import { UnlockForm } from "./UnlockForm";
import { WipeDialog } from "./WipeDialog";

/** AC-04: the master password of a locked vault. The reference also shows the reset dialog over it (`overlay`). */
export function Unlock() {
  const { t } = useT();
  const overlay = useService("dev")?.overlay;
  return (
    <AuthCard>
      <AuthText title={t("access.unlock.title")} />
      <UnlockForm />
      {overlay === "wipe" || overlay === "wipe-ready" ? (
        <WipeDialog defaultOpen typed={overlay === "wipe-ready"} />
      ) : null}
    </AuthCard>
  );
}
