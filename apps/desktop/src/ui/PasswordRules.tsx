import { useT } from "../core/i18n/I18nProvider";
import { passwordRules } from "../core/password-rules";
import { cls } from "./cls";
import { Icon } from "./Icon";
import styles from "./PasswordRules.module.css";

/**
 * The two rules of a new master password, each with a mark that turns into a check when it holds (the sign-up
 * screen and «Change password» of the settings).
 */
export function PasswordRules(props: { password: string }) {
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
