import { useT } from "../core/i18n/I18nProvider";
import { Button } from "./Button";
import { cls } from "./cls";
import { Icon } from "./Icon";
import styles from "./States.module.css";

/** The data did not load: the failure in words and «Retry». */
export function ErrorState(props: {
  title: string;
  text?: string;
  onRetry: () => void;
  center?: boolean;
}) {
  const { t } = useT();
  return (
    <div role="alert" className={cls(styles.empty, props.center && styles.center)}>
      <Icon name="alert" />
      <p className={cls(styles.title)}>{props.title}</p>
      {props.text ? <p>{props.text}</p> : null}
      <Button icon="refresh" onClick={props.onRetry}>
        {t("common.button.retry")}
      </Button>
    </div>
  );
}
