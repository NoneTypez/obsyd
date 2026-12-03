import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { VaultService } from "../../../core/services";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { PasswordField } from "../../../ui/PasswordField";
import { KeyShown } from "./KeyShown";
import styles from "./Security.module.css";
import { type Refusal, refusalOf } from "./use-password-change";

interface Props {
  vault: VaultService;
  /** What the reference state shows typed, and whether it was refused; the key once issued. */
  typed: string;
  wrong: boolean;
  issued?: string | undefined;
  autoFocus: boolean;
  onClose: () => void;
}

/**
 * «Create new key» (ST-07): the master password, then the new recovery key shown once. The key lives only in this
 * dialog's state and goes with it; the core has already replaced the old key when it answers.
 */
export function KeyDialog(props: Props) {
  const { t } = useT();
  const id = useId();
  const [password, setPassword] = useState(props.typed);
  const [refused, setRefused] = useState<Refusal>(props.wrong ? "wrong" : null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(props.issued);
  if (key !== undefined) return <KeyShown value={key} onClose={props.onClose} />;
  const submit = () => {
    setBusy(true);
    props.vault
      .issueRecoveryKey(password)
      .then((issued) => {
        setPassword("");
        setKey(issued.value);
      })
      .catch((error: unknown) => setRefused(refusalOf(error)))
      .finally(() => setBusy(false));
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !busy && props.onClose()}
      size="md"
      icon="key"
      title={t("st.key.title")}
      body={t("st.key.body")}
      autoFocus={props.autoFocus}
      footer={
        <>
          <Button kind="ghost" onClick={props.onClose} disabled={busy}>
            {t("common.button.cancel")}
          </Button>
          <Button kind="primary" type="submit" form={id} loading={busy}>
            {t("st.key.action")}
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
        {refused === "other" ? <Banner tone="bad">{t("st.error.text")}</Banner> : null}
      </form>
    </Dialog>
  );
}
