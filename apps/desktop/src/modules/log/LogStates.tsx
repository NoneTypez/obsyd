import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import type { IconName } from "../../ui/Icon";
import { Skeleton } from "../../ui/Skeleton";
import styles from "./Log.module.css";

/** How the open tab stands: the page hides its tools and the unread flag unless its lines show. */
export type TabState = "loading" | "error" | "empty" | "ready";

// prototype log.js `skel`: ten rows of five bars in the columns of the table.
const BARS = ["30%", "60%", "50%", "40%", "90%"];

export function Loading() {
  return (
    <div className={cls(styles.pad)}>
      {Array.from({ length: 10 }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
        <div key={row} className={cls(styles.skelrow)}>
          {BARS.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Nothing yet (a title, a text and an icon), or nothing of the filter (the text alone). */
export function Empty(props: { icon: IconName; title?: string; text: string }) {
  return (
    <div className={cls(styles.pad, styles.page)}>
      <EmptyState
        center
        icon={props.icon}
        {...(props.title ? { title: props.title } : {})}
        text={props.text}
      />
    </div>
  );
}

export function Failed(props: { title: string; text: string; onRetry: () => void }) {
  return (
    <div className={cls(styles.pad, styles.page)}>
      <ErrorState center title={props.title} text={props.text} onRetry={props.onRetry} />
    </div>
  );
}

/** «Showing 400 of 10,482 events» and «Load more» under the rows (prototype `.lg__more`). */
export function More(props: { text: string; onMore: () => void }) {
  const { t } = useT();
  return (
    <div className={cls(styles.more)}>
      <span className={cls(styles.muted)}>{props.text}</span>
      <Button kind="ghost" size="sm" onClick={props.onMore}>
        {t("lg.more")}
      </Button>
    </div>
  );
}
