import type { AccountRow } from "../../../core/exchanges-service";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { ErrorState } from "../../../ui/ErrorState";
import { Icon } from "../../../ui/Icon";
import { SearchField } from "../../../ui/SearchField";
import { Skeleton } from "../../../ui/Skeleton";
import { type AccountActions, AccountsTable } from "./AccountsTable";
import { findAccounts } from "./accounts-view";
import styles from "./Card.module.css";
import type { AccountsLoad } from "./use-exchange-card";

// The placeholder rows of the reference: six rows, five lines in the columns of the table.
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

function Loading() {
  return (
    <div className={cls(styles.table, styles.skeletons)}>
      {Array.from({ length: 6 }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows
        <div key={row} className={cls(styles.skelrow)}>
          {SKELETON_LINES.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Search, «Refresh balances» (E04, busy while the core reads the exchange) and «Add subaccount keys». */
export function AccountsToolbar(props: {
  query: string;
  onQuery: (query: string) => void;
  refreshing: boolean;
  onRefresh: () => void;
  /** «Add subaccount keys»; none for an own exchange (E09b). */
  onAdd?: (() => void) | undefined;
}) {
  const { t } = useT();
  return (
    <div className={cls(styles.toolbar)}>
      <SearchField label={t("ex.acc.search")} value={props.query} onChange={props.onQuery} />
      <span className={cls(styles.spacer)} />
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="refresh"
        aria-label={t("ex.action.refresh")}
        loading={props.refreshing}
        onClick={props.onRefresh}
      />
      {props.onAdd ? (
        <Button size="sm" icon="plus" onClick={props.onAdd}>
          {t("ex.acc.add")}
        </Button>
      ) : null}
    </div>
  );
}

/** The accounts tab (EX-03): placeholders, the failure, or the table with the hint of a lone main account and the
 * passphrase note of OKX and KuCoin. */
export function AccountsBody(props: {
  load: AccountsLoad;
  query: string;
  passphrase: boolean;
  actions: AccountActions;
  onRetry: () => void;
  sort?: { id: string; desc: boolean } | undefined;
  menuOpen?: string | undefined;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading" || load.kind === "gone") return <Loading />;
  if (load.kind === "error") {
    return (
      <div className={cls(styles.error)}>
        <ErrorState
          center
          title={t("ex.error.tab")}
          text={t("ex.acc.error")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  const rows: AccountRow[] = findAccounts(load.rows, props.query);
  const after = (
    <>
      {load.rows.length === 1 ? (
        <div className={cls(styles.inline)}>
          <EmptyState
            center
            icon="users"
            title={t("ex.acc.empty.title")}
            text={t("ex.acc.empty.text")}
          />
        </div>
      ) : null}
      {props.passphrase ? (
        <p className={cls(styles.note)}>
          <Icon name="key" size="sm" />
          <span>{t("ex.acc.passNote")}</span>
        </p>
      ) : null}
    </>
  );
  return (
    <div className={cls(styles.table)}>
      <AccountsTable
        rows={rows}
        actions={props.actions}
        sort={props.sort}
        menuOpen={props.menuOpen}
        after={after}
      />
    </div>
  );
}
