import { createContext, type ReactNode, useContext, useState } from "react";
import { createPortal } from "react-dom";
import { cls } from "./cls";
import styles from "./Layout.module.css";

const SlotContext = createContext<HTMLElement | null>(null);

/**
 * The place for the actions of a page in the head of the shell. The shell renders `slot` in its head and the
 * page puts its buttons there with `PageActions`, wherever it is in the tree.
 */
export function PageActionsSlot(props: { children: (slot: ReactNode) => ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const slot = <div ref={setElement} className={cls(styles.actions)} />;
  return <SlotContext.Provider value={element}>{props.children(slot)}</SlotContext.Provider>;
}

/** The actions of the current page, shown in the head of the shell. */
export function PageActions(props: { children: ReactNode }) {
  const element = useContext(SlotContext);
  return element ? createPortal(props.children, element) : null;
}
