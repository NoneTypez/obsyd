import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { Checkbox } from "../../../ui/Checkbox";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { KeyBox } from "../../../ui/Reveal";
import styles from "./Security.module.css";

/**
 * The new recovery key, shown once (prototype `st-key-shown`): «Copy» puts it on the clipboard, «Done» opens after
 * «I saved the key». The old key no longer works, so the dialog does not close before that box is ticked.
 */
export function KeyShown(props: { value: string; onClose: () => void }) {
  const { t } = useT();
  const id = useId();
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard
      ?.writeText(props.value)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && saved && props.onClose()}
      size="md"
      icon="key"
      title={t("st.keyshown.title")}
      body={t("st.keyshown.body")}
      autoFocus={false}
      footer={
        <>
          <Button icon="copy" onClick={copy}>
            {t(copied ? "common.button.copied" : "common.button.copy")}
          </Button>
          <Button kind="primary" disabled={!saved} onClick={props.onClose}>
            {t("st.keyshown.done")}
          </Button>
        </>
      }
    >
      <div className={cls(styles.saved)}>
        <KeyBox value={props.value} />
        <Checkbox
          id={`${id}-saved`}
          label={t("st.keyshown.saved")}
          checked={saved}
          onChange={setSaved}
        />
      </div>
    </Dialog>
  );
}
