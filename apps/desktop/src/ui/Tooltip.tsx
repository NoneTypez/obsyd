import * as Radix from "@radix-ui/react-tooltip";
import { type ReactElement, useState } from "react";
import { cls } from "./cls";
import styles from "./Floating.module.css";
import { useFloatingGaps } from "./placement";
import { readTokenMs } from "./tokens";

/**
 * A tooltip over `children` (a control with its own accessible name): after the --dur-delay token on hover or
 * focus, above it and aligned to its end, inside the window.
 */
export function Tooltip(props: { text: string; children: ReactElement; open?: boolean }) {
  const { gap, edge } = useFloatingGaps();
  const [delay] = useState(() => readTokenMs("--dur-delay"));
  return (
    <Radix.Provider delayDuration={delay} skipDelayDuration={0}>
      <Radix.Root {...(props.open === undefined ? {} : { open: props.open })}>
        <Radix.Trigger asChild>{props.children}</Radix.Trigger>
        <Radix.Portal>
          <Radix.Content
            side="top"
            align="end"
            sideOffset={gap}
            collisionPadding={edge}
            className={cls(styles.surface, styles.tooltip)}
          >
            {props.text}
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </Radix.Provider>
  );
}
