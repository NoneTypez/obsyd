import * as Radix from "@radix-ui/react-tabs";
import type { ReactNode } from "react";
import { cls } from "./cls";
import { Entering } from "./Entering";
import styles from "./Layout.module.css";

export interface TabData {
  value: string;
  label: string;
  content: ReactNode;
}

/** Tabs: the arrows move between them and select, the focus stays on the tab; a new tab enters softly. */
export function Tabs(props: { label: string; tabs: TabData[]; defaultValue: string }) {
  return (
    <Radix.Root defaultValue={props.defaultValue}>
      <Radix.List aria-label={props.label} className={cls(styles.tabList)}>
        {props.tabs.map((tab) => (
          <Radix.Trigger key={tab.value} value={tab.value} className={cls(styles.tab)}>
            {tab.label}
          </Radix.Trigger>
        ))}
      </Radix.List>
      {props.tabs.map((tab) => (
        <Radix.Content key={tab.value} value={tab.value}>
          <Entering id={tab.value}>{tab.content}</Entering>
        </Radix.Content>
      ))}
    </Radix.Root>
  );
}
