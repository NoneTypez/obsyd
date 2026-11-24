import type { CSSProperties } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import type { ProxyState } from "../../core/profiles-service";
import { chainOf } from "../../ui/brand/chains";
import { Logo } from "../../ui/brand/Logo";
import { cls } from "../../ui/cls";
import styles from "./Profiles.module.css";

// The parts the list (P01) and the page of a profile (P03) share.

/**
 * The logos of the networks of its wallets, overlapping as the reference draws them. The stack holds room for
 * `slots` logos, the widest stack of the list: the reference draws every row and sizes the column by it, while the
 * table draws only a window of rows, so its columns would otherwise change width while scrolling.
 */
export function Wallets(props: { chains: string[]; slots: number }) {
  const room = { "--slots": props.slots } as CSSProperties;
  return (
    <span className={cls(styles.stack)} style={room}>
      {props.chains.map((key) => {
        const chain = chainOf(key);
        return chain.logo ? <Logo key={key} name={chain.logo} label={chain.label} /> : null;
      })}
    </span>
  );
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
