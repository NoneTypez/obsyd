import { memo, useEffect, useId, useLayoutEffect, useRef } from "react";
import { formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { RunLogLine } from "../../../core/runs-service";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import { Pill } from "../../../ui/Pill";
import styles from "./RunCard.module.css";
import { logText } from "./run-view";

/** One line; memoised by its place, so a new line never draws the ones shown again (criterion 1). */
const Line = memo(function Line(props: { line: RunLogLine }) {
  const { t, lang } = useT();
  const { line } = props;
  return (
    <li className={cls(styles.event)} data-level={line.level}>
      <span className={cls(styles.mono)}>{formatTime(lang, line.at)}</span>
      <span className={cls(styles.body)}>
        {line.level === "info" ? null : (
          <>
            <span className={cls(styles.level)}>
              <Icon name="alert" size="sm" />
              {t(`rn.lvl.${line.level}`)}
            </span>{" "}
          </>
        )}
        <span className={cls(styles.mono)}>{line.step}</span> {logText(line, t, lang)}
      </span>
    </li>
  );
});

/** How close to the end the list must be to follow new lines. */
const STICK = 8;

/**
 * The live log of the run (prototype `.rn__log`): the newest lines at the bottom; it follows new lines while the
 * person is at the end and loads older ones when they scroll to the top.
 */
export function LiveLog(props: {
  lines: RunLogLine[];
  live: boolean;
  more: boolean;
  onOlder: () => void;
}) {
  const { t } = useT();
  const title = useId();
  const list = useRef<HTMLOListElement>(null);
  const atEnd = useRef(true);
  const count = props.lines.length;
  useLayoutEffect(() => {
    const box = list.current;
    if (box && atEnd.current && count > 0) box.scrollTop = box.scrollHeight;
  }, [count]);
  const { more, onOlder } = props;
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const onScroll = () => {
      atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight <= STICK;
      if (box.scrollTop === 0 && more) onOlder();
    };
    box.addEventListener("scroll", onScroll);
    return () => box.removeEventListener("scroll", onScroll);
  }, [more, onOlder]);
  return (
    <aside className={cls(styles.log)}>
      <div className={cls(styles.head)}>
        <h2 id={title} className={cls(styles.title)}>
          {t("rn.r.log")}
        </h2>
        {props.live ? (
          <Pill kind="run" icon="refresh">
            {t("rn.r.live")}
          </Pill>
        ) : (
          <Pill icon="clock">{t("rn.r.ended")}</Pill>
        )}
      </div>
      <ol ref={list} role="log" aria-labelledby={title} className={cls(styles.events)}>
        {props.lines.map((line) => (
          <Line key={line.seq} line={line} />
        ))}
      </ol>
    </aside>
  );
}
