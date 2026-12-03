import { useId, useState } from "react";
import type { BackupFileInfo, RestoreReport } from "../../../core/bindings";
import { useT } from "../../../core/i18n/I18nProvider";
import type { VaultService } from "../../../core/services";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { Field } from "../../../ui/Field";
import { FileRow } from "../../../ui/FileRow";
import { PasswordField } from "../../../ui/PasswordField";
import { TextField } from "../../../ui/TextField";
import { BACKUP_EXT, type RestoreRefusal, restoreRefusalOf } from "./backup-refusal";
import styles from "./Security.module.css";

interface Props {
  vault: VaultService;
  file: BackupFileInfo;
  typed: string;
  wrong: boolean;
  autoFocus: boolean;
  onRestored: (report: RestoreReport) => void;
  onClose: () => void;
}

/**
 * «Restore from backup» over the open vault (ST-08): the chosen file, its password and the typed word, which opens
 * the destructive button. The core checks the word again and refuses while a run goes on (ADR 0101).
 */
function useRestoreForm(props: Props) {
  const [password, setPassword] = useState(props.typed);
  const [typedWord, setTypedWord] = useState("");
  const [refused, setRefused] = useState<RestoreRefusal>(props.wrong ? "file" : null);
  const [busy, setBusy] = useState(false);
  const submit = () => {
    setBusy(true);
    setRefused(null);
    props.vault
      .replaceFromBackup(password, typedWord)
      .then(props.onRestored)
      .catch((error: unknown) => setRefused(restoreRefusalOf(error)))
      .finally(() => setBusy(false));
  };
  const typePassword = (value: string) => {
    setPassword(value);
    setRefused(null);
  };
  return { password, typePassword, typedWord, setTypedWord, refused, busy, submit };
}

export function RestoreDialog(props: Props) {
  const { t } = useT();
  const id = useId();
  const word = t("st.rst.word");
  const { password, typePassword, typedWord, setTypedWord, refused, busy, submit } =
    useRestoreForm(props);
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !busy && props.onClose()}
      size="sm"
      tone="danger"
      icon="alert"
      title={t("st.rst.title")}
      body={t("st.rst.body")}
      autoFocus={props.autoFocus}
      footer={
        <>
          <Button kind="ghost" onClick={props.onClose} disabled={busy}>
            {t("common.button.cancel")}
          </Button>
          <Button
            kind="danger"
            type="submit"
            form={id}
            loading={busy}
            disabled={typedWord !== word}
          >
            {t("st.rst.action")}
          </Button>
        </>
      }
    >
      <form
        id={id}
        className={cls(styles.form)}
        onSubmit={(event) => {
          event.preventDefault();
          if (typedWord === word) submit();
        }}
      >
        <Field id={`${id}-file`} label={t("access.restore.file")} labelAs="text">
          <FileRow file={props.file} ext={BACKUP_EXT} small />
        </Field>
        <PasswordField
          id={`${id}-password`}
          label={t("access.restore.password")}
          value={password}
          disabled={busy}
          invalid={refused === "file"}
          error={refused === "file" ? t("access.restore.error") : undefined}
          onChange={(event) => typePassword(event.target.value)}
        />
        <TextField
          id={`${id}-word`}
          label={t("st.rst.prompt", { word })}
          mono
          value={typedWord}
          disabled={busy}
          onChange={(event) => setTypedWord(event.target.value)}
          data-typed={word}
        />
        {refused === "other" ? <Banner tone="bad">{t("st.error.text")}</Banner> : null}
      </form>
    </Dialog>
  );
}
