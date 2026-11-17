import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { Icon } from "../../ui/Icon";
import styles from "./Access.module.css";
import { passwordRules, strengthOf } from "./password-rules";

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

/** The two rules of the password, each with a mark that turns into a check when it holds. */
export function Rules(props: { password: string }) {
  const { t } = useT();
  const rules = passwordRules(props.password);
  const rows = [
    { met: rules.length, key: "access.password.rule.length" },
    { met: rules.mix, key: "access.password.rule.mix" },
  ];
  return (
    <ul className={cls(styles.rules)}>
      {rows.map((row) => (
        <li key={row.key} className={cls(styles.rule)} data-met={row.met ? "1" : "0"}>
          <Icon name={row.met ? "check" : "circle"} size="sm" />
          <span>{t(row.key)}</span>
        </li>
      ))}
    </ul>
  );
}
