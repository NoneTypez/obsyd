import { useT } from "../../core/i18n/I18nProvider";
import type { RunRow } from "../../core/runs-service";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { HistoryTable } from "./HistoryTable";
import styles from "./Runs.module.css";
import { RUN_FILTERS, type RunFilter } from "./runs-view";
import { SkeletonRows } from "./SkeletonRows";

/** Search and the status filter (All, Done, Stopped, Failed). */
function Toolbar(props: {
  query: string;
  onQuery: (query: string) => void;
  filter: RunFilter;
  onFilter: (filter: RunFilter) => void;
}) {
  const { t } = useT();
  const options = RUN_FILTERS.map((value) => ({ value, label: t(`rn.filter.${value}`) }));
  return (
    <div className={cls(styles.toolbar)}>
      <SearchField label={t("rn.search")} value={props.query} onChange={props.onQuery} />
      <Segmented
        label={t("rn.filter.label")}
        value={props.filter}
        options={options}
        onChange={props.onFilter}
      />
    </div>
  );
}

/** «History»: the runs that ended, searched and filtered; placeholders while the list loads. */
export function HistoryCard(props: {
  rows: RunRow[] | undefined;
  query: string;
  onQuery: (query: string) => void;
  filter: RunFilter;
  onFilter: (filter: RunFilter) => void;
  sort?: { id: string; desc: boolean } | undefined;
  menuOpen?: string | undefined;
}) {
  const { t } = useT();
  const { rows } = props;
  let body = (
    <div className={cls(styles.pad)}>
      <SkeletonRows rows={7} />
    </div>
  );
  if (rows && rows.length === 0) {
    body = (
      <div className={cls(styles.pad, styles.page)}>
        <EmptyState center text={t("rn.filter.empty")} />
      </div>
    );
  } else if (rows) {
    body = <HistoryTable rows={rows} sort={props.sort} menuOpen={props.menuOpen} />;
  }
  return (
    <section aria-label={t("rn.hist.title")} className={cls(styles.card, styles.history)}>
      <h2 className={cls(styles.title)}>{t("rn.hist.title")}</h2>
      <Toolbar
        query={props.query}
        onQuery={props.onQuery}
        filter={props.filter}
        onFilter={props.onFilter}
      />
      <div className={cls(styles.table)}>{body}</div>
    </section>
  );
}
