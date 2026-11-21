import * as Radix from "@radix-ui/react-popover";
import { useState } from "react";
import { formatTime } from "../core/format";
import { useT } from "../core/i18n/I18nProvider";
import type { Connection, NetStatus, SourceStatus } from "../core/net-service";
import { cls } from "./cls";
import floating from "./Floating.module.css";
import { NetIndicator } from "./NetIndicator";
import styles from "./NetPopover.module.css";
import { useFloatingGaps } from "./placement";
import { readTokenPx } from "./tokens";

/** «Not responding», and when the source last answered if it did. */
function DownRow(props: { source: SourceStatus }) {
  const { t, lang } = useT();
  const { lastOk } = props.source;
  const words = [t("shell.net.popover.down")];
  if (lastOk) words.push(t("shell.net.popover.lastOk", { time: formatTime(lang, lastOk) }));
  return (
    <div className={cls(styles.source)}>
      <span className={cls(styles.name)}>{props.source.name}</span>
      <span className={cls(styles.state)}>
        <span className={cls(styles.dot)} aria-hidden="true" />
        {words.join(" · ")}
      </span>
    </div>
  );
}

/** Stable keys for names that may repeat (two own networks can share a label): the name and its repeat. */
function keyed(sources: SourceStatus[]): { key: string; source: SourceStatus }[] {
  const seen = new Map<string, number>();
  return sources.map((source) => {
    const repeat = seen.get(source.name) ?? 0;
    seen.set(source.name, repeat + 1);
    return { key: `${source.name}#${repeat}`, source };
  });
}

/** A group of sources: how many answer and, when only part does, each one that does not. */
function Group(props: { label: string; sources: SourceStatus[]; state: Connection }) {
  const { t } = useT();
  if (props.sources.length === 0) return null;
  const up = props.sources.filter((source) => source.up).length;
  const down = props.state === "partial" ? props.sources.filter((source) => !source.up) : [];
  return (
    <>
      <div className={cls(styles.source)}>
        <span className={cls(styles.name)}>{props.label}</span>
        <span className={cls(styles.state)}>
          {t("shell.net.popover.count", { up, total: props.sources.length })}
        </span>
      </div>
      {keyed(down).map(({ key, source }) => (
        <DownRow key={key} source={source} />
      ))}
    </>
  );
}

/**
 * The connection indicator of the status bar and its popover (SH-04): the sources that answer, those that do
 * not and when they last did. It opens above the status bar at the page gutter, inside the window.
 */
export function NetPopover(props: {
  /** Not connected until the core answers. */
  status?: NetStatus | undefined;
  defaultOpen?: boolean;
}) {
  const { t } = useT();
  const { edge } = useFloatingGaps();
  // The popover sits --space-2 above the status bar (the reference); the button is centred in the bar.
  const [lift] = useState(
    () =>
      readTokenPx("--space-2") +
      (readTokenPx("--statusbar-height") +
        readTokenPx("--border-width") -
        readTokenPx("--target-min")) /
        2,
  );
  const state = props.status?.connection ?? "off";
  const title = t("shell.net.popover.title");
  return (
    <Radix.Root {...(props.defaultOpen ? { defaultOpen: true } : {})}>
      <Radix.Trigger asChild>
        <NetIndicator button state={state} aria-haspopup="dialog" />
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          side="top"
          align="end"
          sideOffset={lift}
          collisionPadding={edge}
          aria-label={title}
          className={cls(floating.surface, styles.popover)}
        >
          <p className={cls(styles.title)}>{title}</p>
          <Group
            label={t("shell.net.popover.networks")}
            sources={props.status?.networks ?? []}
            state={state}
          />
          <Group
            label={t("shell.net.popover.exchanges")}
            sources={props.status?.exchanges ?? []}
            state={state}
          />
          {/* The price source after a balance refresh asked it (D02, Q51); the reference has none. */}
          <Group
            label={t("st.src.group.rates")}
            sources={props.status?.rates ?? []}
            state={state}
          />
          {state === "off" ? (
            <p className={cls(styles.note)}>{t("shell.net.popover.offline")}</p>
          ) : null}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
