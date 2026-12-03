import type { CSSProperties, ReactNode } from "react";
import { cls } from "../cls";
import styles from "./ChainStack.module.css";
import { chainOf } from "./chains";
import { Logo } from "./Logo";

/** Logos overlapping as the reference draws them (prototype `.stack`), with room for `slots` of them. */
export function LogoStack(props: { slots: number; children: ReactNode }) {
  const room = { "--slots": props.slots } as CSSProperties;
  return (
    <span className={cls(styles.stack)} style={room}>
      {props.children}
    </span>
  );
}

/**
 * The logos of stored network keys, overlapping as the reference draws them (a profile's wallets, a project's
 * networks). The stack holds room for `slots` logos, the widest stack of the list: the reference draws every row
 * and sizes the column by it, while the table draws only a window of rows, so its columns would otherwise change
 * width while scrolling. An unknown key has no logo and is left out.
 */
export function ChainStack(props: { chains: readonly string[]; slots: number }) {
  return (
    <LogoStack slots={props.slots}>
      {props.chains.map((key) => {
        const chain = chainOf(key);
        return chain.logo ? <Logo key={key} name={chain.logo} label={chain.label} /> : null;
      })}
    </LogoStack>
  );
}
