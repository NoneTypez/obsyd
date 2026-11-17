import * as Radix from "@radix-ui/react-popover";
import { useState } from "react";
import { formatTime } from "../core/format";
import { useT } from "../core/i18n/I18nProvider";
import type { Connection, NetSources } from "../core/services";
import { cls } from "./cls";
import floating from "./Floating.module.css";
import { NetIndicator } from "./NetIndicator";
import styles from "./NetPopover.module.css";
import { useFloatingGaps } from "./placement";
import { readTokenPx } from "./tokens";

function Group(props: { label: string; names: string[]; state: Connection; sources: NetSources }) {
  const { t, lang } = useT();
  const down =
    props.state === "partial" ? props.names.filter((n) => props.sources.down.includes(n)) : [];
  const up = props.state === "off" ? 0 : props.names.length - down.length;
  const lastOk = t("shell.net.popover.lastOk", {
    time: formatTime(lang, props.sources.lastOk, { timeZone: "UTC" }),
  });
  return (
    <>
      <div className={cls(styles.source)}>
        <span className={cls(styles.name)}>{props.label}</span>
        <span className={cls(styles.state)}>
          {t("shell.net.popover.count", { up, total: props.names.length })}
        </span>
      </div>
      {down.map((name) => (
        <div key={name} className={cls(styles.source)}>
          <span className={cls(styles.name)}>{name}</span>
          <span className={cls(styles.state)}>
            <span className={cls(styles.dot)} aria-hidden="true" />
            {`${t("shell.net.popover.down")} · ${lastOk}`}
          </span>
        </div>
      ))}
    </>
  );
}

const NO_SOURCES: NetSources = {
  networks: [],
  exchanges: [],
  down: [],
  lastOk: "1970-01-01T00:00:00Z",
};

/**
 * The connection indicator of the status bar and its popover (SH-04): the sources that answer, those that do
 * not and when they last did. It opens above the status bar at the page gutter, inside the window.
 */
export function NetPopover(props: {
  state: Connection;
  sources?: NetSources | undefined;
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
  const sources = props.sources ?? NO_SOURCES;
  const title = t("shell.net.popover.title");
  return (
    <Radix.Root {...(props.defaultOpen ? { defaultOpen: true } : {})}>
      <Radix.Trigger asChild>
        <NetIndicator button state={props.state} aria-haspopup="dialog" />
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
            names={sources.networks}
            state={props.state}
            sources={sources}
          />
          <Group
            label={t("shell.net.popover.exchanges")}
            names={sources.exchanges}
            state={props.state}
            sources={sources}
          />
          {props.state === "off" ? (
            <p className={cls(styles.note)}>{t("shell.net.popover.offline")}</p>
          ) : null}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
