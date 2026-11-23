import { useT } from "../../../../core/i18n/I18nProvider";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { EmptyState } from "../../../../ui/EmptyState";
import { ErrorState } from "../../../../ui/ErrorState";
import { SearchField } from "../../../../ui/SearchField";
import { Segmented } from "../../../../ui/Segmented";
import { Skeleton } from "../../../../ui/Skeleton";
import cardStyles from "../Card.module.css";
import styles from "./Addresses.module.css";
import type { Show } from "./addresses-view";

/** «Set address», «Import CSV», «Pull via API»: the toolbar (small) and the empty state (normal, the first
 * primary) draw the same three. */
export interface AddressStarts {
  set: () => void;
  csv: () => void;
  pull: () => void;
}

function Starts(props: { starts: AddressStarts; small?: boolean }) {
  const { t } = useT();
  const size = props.small ? "sm" : "md";
  return (
    <>
      <Button
        size={size}
        kind={props.small ? "default" : "primary"}
        icon="plus"
        onClick={props.starts.set}
      >
        {t("ex.addr.set")}
      </Button>
      <Button size={size} icon="file" onClick={props.starts.csv}>
        {t("ex.addr.csv")}
      </Button>
      <Button size={size} icon="download" onClick={props.starts.pull}>
        {t("ex.addr.pull")}
      </Button>
    </>
  );
}

/** Search, «All / Without address», «N wallets without address» (the skipped list) and the three starts. */
export function AddressesToolbar(props: {
  query: string;
  onQuery: (query: string) => void;
  show: Show;
  onShow: (show: Show) => void;
  /** The wallets without an address; `null` while there is no list (the button is not drawn). */
  waiting: number | null;
  onSkipped: () => void;
  starts: AddressStarts;
}) {
  const { t, plural } = useT();
  const shows = [
    { value: "all" as const, label: t("ex.addr.show.all") },
    { value: "missing" as const, label: t("ex.addr.show.missing") },
  ];
  return (
    <div className={cls(cardStyles.toolbar)}>
      <SearchField label={t("ex.addr.search")} value={props.query} onChange={props.onQuery} />
      <Segmented
        label={t("ex.addr.show")}
        value={props.show}
        options={shows}
        onChange={props.onShow}
      />
      {props.waiting === null ? null : (
        <Button size="sm" icon="alert" onClick={props.onSkipped}>
          {plural("ex.addr.missingBtn", props.waiting)}
        </Button>
      )}
      <span className={cls(cardStyles.spacer)} />
      <Starts starts={props.starts} small />
    </div>
  );
}

// The placeholder rows of the reference: nine rows, five lines in the columns of the table.
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

export function AddressesLoading() {
  return (
    <div className={cls(cardStyles.table, cardStyles.skeletons)}>
      {Array.from({ length: 9 }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows
        <div key={row} className={cls(cardStyles.skelrow)}>
          {SKELETON_LINES.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function AddressesError(props: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <div className={cls(cardStyles.error)}>
      <ErrorState
        center
        title={t("ex.error.tab")}
        text={t("ex.addr.error")}
        onRetry={props.onRetry}
      />
    </div>
  );
}

/** «No deposit addresses yet» with the three starts. */
export function AddressesEmpty(props: { starts: AddressStarts }) {
  const { t } = useT();
  const actions = (
    <div className={cls(styles.actions)}>
      <Starts starts={props.starts} />
    </div>
  );
  return (
    <div className={cls(cardStyles.error)}>
      <EmptyState
        center
        icon="link"
        title={t("ex.addr.empty.title")}
        text={t("ex.addr.empty.text")}
        action={actions}
      />
    </div>
  );
}
