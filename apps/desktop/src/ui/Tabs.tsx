import * as Radix from "@radix-ui/react-tabs";
import type { ReactNode } from "react";
import { cls } from "./cls";
import { Entering } from "./Entering";
import styles from "./Layout.module.css";

export interface TabData {
  value: string;
  /** The name of the tab; it may hold a count beside the word (the plugins tabs, PL04). */
  label: ReactNode;
  content: ReactNode;
}

/** Either the tab list keeps its own choice (`defaultValue`), or the page holds it (`value`, `onValueChange`). */
type Choice =
  | { defaultValue: string; value?: undefined; onValueChange?: undefined }
  | { value: string; onValueChange: (value: string) => void; defaultValue?: undefined };

/** Tabs: the arrows move between them and select, the focus stays on the tab; a new tab enters softly. */
export function Tabs(
  props: Choice & {
    label: string;
    tabs: TabData[];
    /** The layout of the list and the panels (for example the gap between them). */
    className?: string | undefined;
    /** The layout of a panel and of its soft entry (for example a column that fills the card, E03). */
    panelClassName?: string | undefined;
  },
) {
  const choice =
    props.value === undefined
      ? { defaultValue: props.defaultValue }
      : { value: props.value, onValueChange: props.onValueChange };
  return (
    <Radix.Root {...choice} className={props.className}>
      <Radix.List aria-label={props.label} className={cls(styles.tabList)}>
        {props.tabs.map((tab) => (
          <Radix.Trigger key={tab.value} value={tab.value} className={cls(styles.tab)}>
            {tab.label}
          </Radix.Trigger>
        ))}
      </Radix.List>
      {props.tabs.map((tab) => (
        <Radix.Content key={tab.value} value={tab.value} className={props.panelClassName}>
          <Entering id={tab.value} className={props.panelClassName}>
            {tab.content}
          </Entering>
        </Radix.Content>
      ))}
    </Radix.Root>
  );
}
