import type { AccountRow } from "../../../core/exchanges-service";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { ErrorState } from "../../../ui/ErrorState";
import { FilterMenu } from "../../../ui/FilterMenu";
import { Icon } from "../../../ui/Icon";
import { SearchField } from "../../../ui/SearchField";
import { Skeleton } from "../../../ui/Skeleton";
import { BalancesTable } from "./BalancesTable";
import { balanceItems, findBalances } from "./balances-view";
import styles from "./Card.module.css";
import type { BalancesLoad } from "./use-balances";

// The placeholder rows of the reference: eight rows, five lines in the columns of the table.
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

function Loading() {
  return (
    <div className={cls(styles.table, styles.skeletons)}>
      {Array.from({ length: 8 }, (_, row) => (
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

/** The account whose balances show: a small choice of the accounts of the exchange, the main one first. */
function AccountChoice(props: {
  accounts: AccountRow[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const { t } = useT();
  const chosen = props.accounts.find((a) => a.id === props.value);
  const trigger = (
    <button type="button" className={cls(styles.choice)} aria-label={t("ex.bal.account")}>
      <span className={cls(styles.ellipsis)}>{chosen?.label ?? ""}</span>
      <Icon name="chevron-down" size="sm" />
    </button>
  );
  return (
    <FilterMenu
      trigger={trigger}
      value={props.value ?? ""}
      options={props.accounts.map((a) => ({ value: a.id, label: a.label, lead: null }))}
      onChange={props.onChange}
    />
  );
}

/** Search, the account and «Refresh balances» (busy while the core reads the exchange). */
export function BalancesToolbar(props: {
  query: string;
  onQuery: (query: string) => void;
  accounts: AccountRow[];
  account: string | null;
  onAccount: (id: string) => void;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { t } = useT();
  return (
    <div className={cls(styles.toolbar)}>
      <SearchField label={t("ex.bal.search")} value={props.query} onChange={props.onQuery} />
      <AccountChoice accounts={props.accounts} value={props.account} onChange={props.onAccount} />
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
    </div>
  );
}

/** The balances tab (EX-03, E04): placeholders, the failure with «Retry», «Nothing on this account» or the table. */
export function BalancesBody(props: {
  load: BalancesLoad;
  query: string;
  onRetry: () => void;
  sort?: { id: string; desc: boolean } | undefined;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    return (
      <div className={cls(styles.error)}>
        <ErrorState
          center
          title={t("ex.error.tab")}
          text={t("ex.bal.error")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  if (load.rows.length === 0) {
    return (
      <div className={cls(styles.error)}>
        <EmptyState center icon="wallets" title={t("ex.bal.empty")} />
      </div>
    );
  }
  return (
    <div className={cls(styles.table, styles.flush)}>
      <BalancesTable items={findBalances(balanceItems(load.rows), props.query)} sort={props.sort} />
    </div>
  );
}
