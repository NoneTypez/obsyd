import { useT } from "../../../../core/i18n/I18nProvider";
import type { HiddenToken } from "../../../../core/wallets-service";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Dialog } from "../../../../ui/Dialog";
import { Switch } from "../../../../ui/Switch";
import { Amount, TokenMark } from "../TokensTable";
import styles from "./Tokens.module.css";

/**
 * The hidden found tokens of the wallet (W11, ADR 0103): taken for spam by the core or hidden by the person. A
 * switch shows the token in every wallet; the list closes when it is empty.
 */
export function HiddenTokensDialog(props: {
  hidden: HiddenToken[];
  onShow: (token: HiddenToken) => void;
  onClose: () => void;
  still: boolean;
}) {
  const { t } = useT();
  const withNetwork = new Set(props.hidden.map((token) => token.network)).size > 1;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && props.onClose()}
      size="md"
      icon="eye-off"
      title={t("wl.tok.hidden.title")}
      body={t("wl.tok.hidden.text")}
      autoFocus={!props.still}
      footer={<Button onClick={props.onClose}>{t("common.button.close")}</Button>}
    >
      <ul className={cls(styles.list)}>
        {props.hidden.map((token) => (
          <li key={`${token.network} ${token.token}`} className={cls(styles.item)}>
            <span className={cls(styles.name)}>
              <TokenMark asset={token.asset} />
              <span>{withNetwork ? `${token.asset} · ${token.networkName}` : token.asset}</span>
            </span>
            <Amount raw={token.amount.raw} decimals={token.amount.decimals} />
            <span className={cls(styles.why)}>
              {t(token.byYou ? "wl.tok.hidden.byYou" : "wl.tok.hidden.spam")}
            </span>
            <Switch
              label={t("common.field.show")}
              name={t("wl.tok.show", { name: token.asset })}
              checked={false}
              onChange={() => props.onShow(token)}
            />
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
