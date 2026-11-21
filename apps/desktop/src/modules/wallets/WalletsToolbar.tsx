import { useT } from "../../core/i18n/I18nProvider";
import type { WalletRow } from "../../core/wallets-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { NetFilter } from "./NetFilter";
import styles from "./Wallets.module.css";
import type { Owner } from "./wallets-view";

const OWNERS: Owner[] = ["all", "pool", "assigned"];

/**
 * The toolbar of the list: search, the network menu (W05), the owner filter, an own EVM network (W06), «Refresh
 * balances» and the export (W08). The buttons of later tasks are drawn as the reference shows them (Q54).
 */
export function WalletsToolbar(props: {
  query: string;
  onQuery: (query: string) => void;
  owner: Owner;
  onOwner: (owner: Owner) => void;
  busy: boolean;
  onRefresh: () => void;
  /** «Add EVM network» (W06). */
  onEvm: () => void;
  /** «Export CSV» (W08): the selected rows, or every wallet. */
  onExport: () => void;
  rows: readonly WalletRow[];
  network: string;
  onNetwork: (network: string) => void;
  netMenu?: boolean | undefined;
}) {
  const { t } = useT();
  const owners = OWNERS.map((value) => ({ value, label: t(`wl.owner.${value}`) }));
  return (
    <div className={cls(styles.toolbar)}>
      <SearchField label={t("wl.search")} value={props.query} onChange={props.onQuery} />
      <NetFilter
        rows={props.rows}
        value={props.network}
        onChange={props.onNetwork}
        defaultOpen={props.netMenu}
      />
      <Segmented
        label={t("wl.owner.label")}
        value={props.owner}
        options={owners}
        onChange={props.onOwner}
      />
      <span className={cls(styles.spacer)} />
      <Button kind="ghost" size="sm" icon="plus" onClick={props.onEvm}>
        {t("wl.action.evm")}
      </Button>
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="refresh"
        aria-label={t("wl.action.refresh")}
        loading={props.busy}
        onClick={props.onRefresh}
      />
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="download"
        aria-label={t("wl.action.export")}
        onClick={props.onExport}
      />
    </div>
  );
}
