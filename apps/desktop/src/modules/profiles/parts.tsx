import { useT } from "../../core/i18n/I18nProvider";
import type { ProxyState } from "../../core/profiles-service";
import { ChainStack } from "../../ui/brand/ChainStack";
import { cls } from "../../ui/cls";
import styles from "./Profiles.module.css";

// The parts the list (P01) and the page of a profile (P03) share.

/** The logos of the networks of its wallets (the shared `ChainStack`). */
export function Wallets(props: { chains: string[]; slots: number }) {
  return <ChainStack chains={props.chains} slots={props.slots} />;
}

export function ProxyStatus(props: { state: ProxyState }) {
  const { t } = useT();
  return (
    <span className={cls(styles.status, styles[props.state])}>
      {props.state === "none" ? null : <span className={cls(styles.dot)} />}
      {t(`pr.proxy.${props.state}`)}
    </span>
  );
}
