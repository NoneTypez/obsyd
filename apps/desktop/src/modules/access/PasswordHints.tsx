import { useT } from "../../core/i18n/I18nProvider";
import { strengthOf } from "../../core/password-rules";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";

/** Three segments filled by the strength of the password, and its word once something is typed. */
export function Strength(props: { password: string }) {
  const { t } = useT();
  const level = strengthOf(props.password);
  return (
    <div className={cls(styles.strength)} data-level={level}>
      <span className={cls(styles.seg)} />
      <span className={cls(styles.seg)} />
      <span className={cls(styles.seg)} />
      {level ? (
        <span className={cls(styles.word)}>{t(`access.password.strength.${level}`)}</span>
      ) : null}
    </div>
  );
}
