import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../cls";
import { PasswordField } from "../PasswordField";
import { TextField } from "../TextField";
import styles from "./Export.module.css";

/**
 * The master password and the typed word that a secret column needs (ADR 0022, 0033). The core checks both again;
 * here they only open the button. A wrong password comes back from the core and shows under its field.
 */
export function ExportGate(props: {
  password: string;
  word: string;
  wrongPassword: boolean;
  onPassword: (value: string) => void;
  onWord: (value: string) => void;
}) {
  const { t } = useT();
  const word = t("wl.exp.keys.word");
  return (
    <div className={cls(styles.gate)}>
      <PasswordField
        id="ex-pw"
        label={t("access.unlock.field")}
        hint={t("ex2.pw.hint")}
        error={props.wrongPassword ? t("access.unlock.error") : undefined}
        value={props.password}
        onChange={(event) => props.onPassword(event.target.value)}
      />
      <TextField
        id="ex-word"
        label={t("wl.exp.keys.prompt", { word })}
        mono
        placeholder={word}
        value={props.word}
        onChange={(event) => props.onWord(event.target.value)}
      />
    </div>
  );
}
