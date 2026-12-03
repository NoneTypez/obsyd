import { useId, useState } from "react";
import type { BackupSaved } from "../../../core/bindings";
import { useT } from "../../../core/i18n/I18nProvider";
import type { VaultService } from "../../../core/services";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { PasswordField } from "../../../ui/PasswordField";
import { BACKUP_EXT, type ExportRefusal, exportRefusalOf } from "./backup-refusal";
import styles from "./Security.module.css";

interface Props {
  vault: VaultService;
  /** The name the system dialog will offer, without the extension. */
  name: string;
  typed: string;
  failed: boolean;
  autoFocus: boolean;
  onSaved: (saved: BackupSaved) => void;
  onClose: () => void;
}

/**
 * «Export backup» (ST-08): the master password, then the core's «Save as». A closed system dialog leaves this one
 * open; a place that cannot be written says so in the reference's banner.
 */
export function ExportDialog(props: Props) {
  const { t } = useT();
  const id = useId();
  const [password, setPassword] = useState(props.typed);
  const [refused, setRefused] = useState<ExportRefusal>(props.failed ? "place" : null);
  const [busy, setBusy] = useState(false);
  const submit = () => {
    setBusy(true);
    setRefused(null);
    props.vault
      .exportBackup(password)
      .then((saved) => saved && props.onSaved(saved))
      .catch((error: unknown) => setRefused(exportRefusalOf(error)))
      .finally(() => setBusy(false));
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !busy && props.onClose()}
      size="sm"
      icon="download"
      title={t("st.exp.title")}
      body={t("st.exp.body")}
      autoFocus={props.autoFocus}
      footer={
        <>
          <Button kind="ghost" onClick={props.onClose} disabled={busy}>
            {t("common.button.cancel")}
          </Button>
          <Button kind="primary" type="submit" form={id} loading={busy}>
            {t("st.exp.action")}
          </Button>
        </>
      }
    >
      <form
        id={id}
        className={cls(styles.form)}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <PasswordField
          id={`${id}-password`}
          label={t("access.unlock.field")}
          value={password}
          disabled={busy}
          invalid={refused === "wrong"}
          error={refused === "wrong" ? t("st.err.password") : undefined}
          onChange={(event) => {
            setPassword(event.target.value);
            setRefused(null);
          }}
        />
        <p className={cls(styles.place)}>
          <Icon name="folder" size="sm" />
          <span>{t("st.exp.os", { file: props.name + BACKUP_EXT })}</span>
        </p>
        {refused === "place" ? <Banner tone="bad">{t("st.exp.error")}</Banner> : null}
        {refused === "other" ? <Banner tone="bad">{t("st.error.text")}</Banner> : null}
      </form>
    </Dialog>
  );
}
