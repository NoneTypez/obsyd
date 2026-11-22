import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { Logo } from "../../ui/brand/Logo";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import { Skeleton } from "../../ui/Skeleton";
import styles from "./Exchanges.module.css";
import { ExchangesTable } from "./ExchangesTable";
import { EXCHANGES } from "./exchanges-view";
import type { ExchangesLoad } from "./use-exchanges";

// The placeholder rows of the reference: eight rows, five lines in the columns of the table.
const SKELETON_ROWS = 8;
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

function Loading() {
  return (
    <div className={cls(styles.list)}>
      {Array.from({ length: SKELETON_ROWS }, (_, row) => (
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

/** Nothing connected: a button per exchange opens its connect dialog. */
function NoExchanges(props: { onConnect: (id: string) => void }) {
  const { t } = useT();
  const buttons = (
    <div className={cls(styles.choices)}>
      {EXCHANGES.map((exchange) => (
        <Button
          key={exchange.id}
          size="sm"
          lead={<Logo name={exchange.id} />}
          onClick={() => props.onConnect(exchange.id)}
        >
          {exchange.name}
        </Button>
      ))}
    </div>
  );
  return (
    <EmptyState
      center
      icon="exchanges"
      title={t("ex.empty.title")}
      text={t("ex.empty.text")}
      action={buttons}
    />
  );
}

/** What the card shows: placeholders, the failure, no exchange yet, or the list of the eight. */
export function ExchangesBody(props: {
  load: ExchangesLoad;
  onRetry: () => void;
  onConnect: (id: string) => void;
  onDisconnect: (id: string) => void;
  menuOpen?: string | undefined;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    return (
      <div className={cls(styles.list, styles.page)}>
        <ErrorState
          center
          title={t("ex.error.title")}
          text={t("ex.error.text")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  if (load.list.rows.length === 0) {
    return (
      <div className={cls(styles.list, styles.page)}>
        <NoExchanges onConnect={props.onConnect} />
      </div>
    );
  }
  return (
    <div className={cls(styles.list)}>
      <ExchangesTable
        list={load.list}
        onConnect={props.onConnect}
        onDisconnect={props.onDisconnect}
        menuOpen={props.menuOpen}
      />
    </div>
  );
}
