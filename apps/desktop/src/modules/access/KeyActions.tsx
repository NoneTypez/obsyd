import { useEffect, useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";

/** How long «Copy» says «Copied» (no token in the reference; Q36). */
const COPIED_VISIBLE_MS = 2000;

/** «Copy» through the clipboard of the window, «Save to file» through the core (ADR 0030). */
export function KeyActions(props: { value: string }) {
  const { t } = useT();
  const vault = useService("vault");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    navigator.clipboard?.writeText(props.value).then(
      () => setCopied(true),
      () => undefined,
    );
  };
  // The core shows the "Save as" dialog and writes the key it holds; a closed dialog writes nothing.
  const save = () => {
    vault?.saveRecoveryKey().catch(() => undefined);
  };

  return (
    <div className={cls(styles.row)}>
      <Button icon="copy" onClick={copy}>
        {t(copied ? "common.button.copied" : "common.button.copy")}
      </Button>
      <Button icon="download" onClick={save}>
        {t("access.recovery.save")}
      </Button>
    </div>
  );
}
