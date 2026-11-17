import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";
import { AuthCard, AuthText } from "./AuthCard";
import { AutoLockRuns } from "./AutoLockRuns";
import { UnlockForm } from "./UnlockForm";

/** AC-05: the vault locked by itself. The runs go on (ADR 0006) and the screen says how many; a new one waits. */
export function AutoLock() {
  const { t, plural } = useT();
  const shell = useService("shell");
  const runs = shell?.runs ?? [];
  const count = shell?.runs ? runs.length : (shell?.runsActive ?? 0);
  return (
    <AuthCard>
      <AuthText title={t("access.autolock.title")} />
      <p className={cls(styles.lead)}>
        {plural("access.autolock.runs", count)} {t("access.autolock.lead")}
      </p>
      <AutoLockRuns runs={runs} />
      <UnlockForm />
    </AuthCard>
  );
}
