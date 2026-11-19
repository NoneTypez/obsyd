import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { Icon } from "../../ui/Icon";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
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
}) {
  const { t } = useT();
  const owners = OWNERS.map((value) => ({ value, label: t(`wl.owner.${value}`) }));
  return (
    <div className={cls(styles.toolbar)}>
      <SearchField label={t("wl.search")} value={props.query} onChange={props.onQuery} />
      <Button size="sm">
        <span className={cls(styles.trail)}>
          {t("dash.balance.network.all")}
          <Icon name="chevron-down" size="sm" />
        </span>
      </Button>
      <Segmented
        label={t("wl.owner.label")}
        value={props.owner}
        options={owners}
        onChange={props.onOwner}
      />
      <span className={cls(styles.spacer)} />
      <Button kind="ghost" size="sm" icon="plus">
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
      <Button kind="ghost" size="sm" iconOnly icon="download" aria-label={t("wl.action.export")} />
    </div>
  );
}
