import { useT } from "../../core/i18n/I18nProvider";
import type { WalletMenuPreset } from "../../core/stub/wallet-menu-presets";
import type { WalletRow } from "../../core/wallets-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import { Skeleton } from "../../ui/Skeleton";
import type { SelectionStore } from "../../ui/table/selection";
import type { WalletActions } from "./menu/use-wallet-menu";
import type { WalletsLoad } from "./use-wallets";
import styles from "./Wallets.module.css";
import { WalletsTable } from "./WalletsTable";

// The placeholder rows of the reference: ten rows, five lines in the columns of the table.
const SKELETON_ROWS = 10;
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

function Loading() {
  return (
    <div className={cls(styles.pad)}>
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

/** No wallet yet: generate (W03) or import (W04). */
function NoWallets(props: { onGenerate: () => void; onImport: () => void }) {
  const { t } = useT();
  const actions = (
    <div className={cls(styles.actions)}>
      <Button kind="primary" icon="plus" onClick={props.onGenerate}>
        {t("wl.action.generate")}
      </Button>
      <Button onClick={props.onImport}>{t("wl.action.import")}</Button>
    </div>
  );
  return (
    <EmptyState
      center
      icon="wallets"
      title={t("wl.empty.title")}
      text={t("wl.empty.text")}
      action={actions}
    />
  );
}

/** What the card shows below the toolbar: placeholders, the failure, the empty vault, an empty pool or the table. */
export function WalletsBody(props: {
  load: WalletsLoad;
  rows: WalletRow[];
  onRetry: () => void;
  selection: SelectionStore;
  actions: WalletActions;
  onGenerate: () => void;
  onImport: () => void;
  sort?: { id: string; desc: boolean } | undefined;
  menu?: WalletMenuPreset | undefined;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    return (
      <div className={cls(styles.pad)}>
        <ErrorState
          center
          title={t("wl.error.title")}
          text={t("wl.error.text")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  if (load.rows.length === 0)
    return (
      <div className={cls(styles.pad)}>
        <NoWallets onGenerate={props.onGenerate} onImport={props.onImport} />
      </div>
    );
  if (props.rows.length === 0) {
    return (
      <div className={cls(styles.pad)}>
        <EmptyState center icon="wallets" title={t("wl.empty.pool")} />
      </div>
    );
  }
  return (
    <WalletsTable
      rows={props.rows}
      selection={props.selection}
      actions={props.actions}
      sort={props.sort}
      menu={props.menu}
    />
  );
}
