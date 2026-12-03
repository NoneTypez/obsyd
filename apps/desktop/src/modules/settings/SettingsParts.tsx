import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { ErrorState } from "../../ui/ErrorState";
import { Skeleton } from "../../ui/Skeleton";
import styles from "./Settings.module.css";
import table from "./SettingsTable.module.css";

/** A source's state (prototype `.status`): the dot and the word, always together. */
export function SourceState(props: { state: "ok" | "fail" | "unchecked"; label: string }) {
  return (
    <span className={cls(table.status)} data-state={props.state}>
      <span className={cls(table.dot)} />
      {props.label}
    </span>
  );
}

const WIDTHS = ["60%", "80%", "50%", "40%"];
/** The rows of a table that is being read (prototype `skel(n)`: 8 by default, 9 for the proxies). */
export function SettingsSkeleton(props: { rows?: number }) {
  const rows = Array.from({ length: props.rows ?? 8 }, (_, i) => `row-${i}`);
  return (
    <div aria-busy="true" className={cls(table.skeletons)}>
      {rows.map((row) => (
        <div key={row} className={cls(table.skelrow)}>
          {WIDTHS.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** A section that could not be read (prototype `errorBox`). */
export function SettingsError(props: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <div className={cls(styles.bare)}>
      <ErrorState
        title={t("st.error.title")}
        text={t("st.error.text")}
        onRetry={props.onRetry}
        center
      />
    </div>
  );
}

/** The short text under a section's title (prototype `.st__lead`). */
export function Lead(props: { text: string }) {
  return <p className={cls(styles.lead)}>{props.text}</p>;
}
