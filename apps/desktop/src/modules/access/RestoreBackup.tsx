import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { Field } from "../../ui/Field";
import { FileRow } from "../../ui/FileRow";
import { PasswordField } from "../../ui/PasswordField";
import styles from "./Access.module.css";
import { AuthCard, AuthText } from "./AuthCard";
import { RestoreBar, RestoreResult } from "./RestoreParts";
import { useRestore } from "./restore-state";

/**
 * AC-04: restore from a backup (ADR 0032). The core shows the "Open" dialog and keeps the path; here the person
 * sees the file, types the backup password (it becomes the master password) and watches the bar.
 */
export function RestoreBackup() {
  const { t } = useT();
  const restore = useRestore(useService("vault"), useService("dev")?.access?.restore);

  if (restore.report) {
    return (
      <AuthCard>
        <AuthText title={t("access.restore.done.title")} />
        <RestoreResult report={restore.report} />
      </AuthCard>
    );
  }
  const working = restore.percent !== undefined;
  return (
    <AuthCard back="/access/welcome">
      <AuthText title={t("access.restore.title")} lead={t("access.restore.lead")} />
      {restore.file ? (
        <FileRow file={restore.file} />
      ) : (
        <Field id="access-backup-file" label={t("access.restore.file")} labelAs="text">
          <Button size="lg" block icon="folder" onClick={restore.pick}>
            {t("access.restore.choose")}
          </Button>
        </Field>
      )}
      {restore.file && working ? <RestoreBar percent={restore.percent ?? 0} /> : null}
      {restore.file && !working ? (
        <>
          <PasswordField
            id="access-backup-password"
            label={t("access.restore.password")}
            value={restore.password}
            error={restore.refused ? t("access.restore.error") : undefined}
            onChange={(event) => restore.setPassword(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && restore.submit()}
          />
          <div className={cls(styles.actions)}>
            <Button
              kind="primary"
              size="lg"
              block
              disabled={restore.password === ""}
              onClick={restore.submit}
            >
              {t("access.restore.submit")}
            </Button>
          </div>
        </>
      ) : null}
    </AuthCard>
  );
}
