import { useT } from "../../../../core/i18n/I18nProvider";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import styles from "./Tokens.module.css";

/** Under the tokens: the hidden ones when there are some, and «Add token by contract» on an EVM wallet (W11). */
export function TokensFooter(props: {
  hidden: number;
  onHidden: () => void;
  onAdd: (() => void) | undefined;
}) {
  const { t } = useT();
  if (props.hidden === 0 && !props.onAdd) return null;
  return (
    <div className={cls(styles.foot)}>
      {props.hidden > 0 ? (
        <Button kind="ghost" size="sm" icon="eye-off" onClick={props.onHidden}>
          {t("wl.tok.hidden.count", { count: props.hidden })}
        </Button>
      ) : (
        <span />
      )}
      {props.onAdd ? (
        <Button kind="ghost" size="sm" icon="plus" onClick={props.onAdd}>
          {t("wl.tok.add")}
        </Button>
      ) : null}
    </div>
  );
}
