import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cls } from "./cls";
import styles from "./Layout.module.css";

const SlotContext = createContext<HTMLElement | null>(null);
// The title a page gives itself (P03: a profile is named by its data, not by the route). The setter is stable, so
// a page that sets it does not run again when the title changes.
const TitleContext = createContext<string | undefined>(undefined);
const SetTitleContext = createContext<((title: string | undefined) => void) | null>(null);

/**
 * The place for the actions of a page in the head of the shell. The shell renders `slot` in its head and the
 * page puts its buttons there with `PageActions`, wherever it is in the tree; a page may also name itself there
 * with `PageOwnTitle`.
 */
export function PageActionsSlot(props: { children: (slot: ReactNode) => ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [title, setTitle] = useState<string | undefined>(undefined);
  const slot = <div ref={setElement} className={cls(styles.actions)} />;
  return (
    <SetTitleContext.Provider value={setTitle}>
      <TitleContext.Provider value={title}>
        <SlotContext.Provider value={element}>{props.children(slot)}</SlotContext.Provider>
      </TitleContext.Provider>
    </SetTitleContext.Provider>
  );
}

/** The actions of the current page, shown in the head of the shell. */
export function PageActions(props: { children: ReactNode }) {
  const element = useContext(SlotContext);
  return element ? createPortal(props.children, element) : null;
}

/** The title of the current page when its route lets the page name itself; it goes when the page goes. */
export function PageOwnTitle(props: { title: string }) {
  const set = useContext(SetTitleContext);
  useEffect(() => {
    set?.(props.title);
    return () => set?.(undefined);
  }, [set, props.title]);
  return null;
}

/** The title the current page gave itself, if any. */
export function useOwnTitle(): string | undefined {
  return useContext(TitleContext);
}
