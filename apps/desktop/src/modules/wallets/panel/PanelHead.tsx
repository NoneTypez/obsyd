import { formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { WalletRow } from "../../../core/wallets-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { copyAddress } from "../columns";
import { shortAddress } from "../wallets-view";
import styles from "./Panel.module.css";

/** The address under the title, shortened, with its copy button (the whole address goes to the clipboard). */
export function PanelAddress(props: { row: WalletRow }) {
  const { t } = useT();
  return (
    <span className={cls(styles.cell, styles.address)}>
      <span>{shortAddress(props.row.address)}</span>
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="copy"
        aria-label={t("wl.menu.copy")}
        onClick={() => copyAddress(props.row)}
      />
    </span>
  );
}

/**
 * The value and the profile of the wallet, then its actions: «Show key» (W05), «Send» (W07) and the refresh of
 * this wallet.
 */
export function PanelSummary(props: {
  row: WalletRow;
  busy: boolean;
  onRefresh: () => void;
  onKey?: (() => void) | undefined;
  /** Gets the button, so the focus can come back to it when the dialog closes. */
  onSend?: ((opener: HTMLElement) => void) | undefined;
}) {
  const { t, lang } = useT();
  const { usd, profile } = props.row;
  return (
    <>
      <div className={cls(styles.sum)}>
        <div className={cls(styles.stat)}>
          <span>{t("wl.panel.total")}</span>
          <strong className={cls(styles.big)}>
            {usd ? formatUsdRaw(lang, usd.raw, usd.decimals) : t("lg.none")}
          </strong>
        </div>
        <div className={cls(styles.stat)}>
          <span>{t("wl.panel.profile")}</span>
          <strong>{profile ?? t("wl.pool")}</strong>
        </div>
      </div>
      <div className={cls(styles.actions)}>
        <Button icon="key" onClick={props.onKey}>
          {t("wl.menu.key")}
        </Button>
        <Button icon="send" onClick={(event) => props.onSend?.(event.currentTarget)}>
          {t("wl.menu.send")}
        </Button>
        <Button
          kind="ghost"
          iconOnly
          icon="refresh"
          aria-label={t("wl.action.refresh")}
          aria-busy={props.busy}
          disabled={props.busy}
          onClick={props.onRefresh}
        />
      </div>
    </>
  );
}
