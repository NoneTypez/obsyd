import { useT } from "../../core/i18n/I18nProvider";
import type { WalletRow } from "../../core/wallets-service";
import { Button } from "../../ui/Button";
import { chainOf } from "../../ui/brand/chains";
import { Logo } from "../../ui/brand/Logo";
import { cls } from "../../ui/cls";
import { FilterMenu } from "../../ui/FilterMenu";
import { Icon } from "../../ui/Icon";
import styles from "./Wallets.module.css";
import { ALL_NETWORKS, networksOf } from "./wallets-view";

function lead(network: string) {
  const logo = network === ALL_NETWORKS ? undefined : chainOf(network).logo;
  if (logo) return <Logo name={logo} className={styles.menuLogo} />;
  return <Icon name="layout" size="sm" />;
}

/**
 * «All networks» (W05): the networks of the list in the order of the reference; the button shows the chosen one
 * with its logo. The list is filtered in the window.
 */
export function NetFilter(props: {
  rows: readonly WalletRow[];
  value: string;
  onChange: (network: string) => void;
  defaultOpen?: boolean | undefined;
}) {
  const { t } = useT();
  const labelOf = (network: string) =>
    network === ALL_NETWORKS ? t("dash.balance.network.all") : chainOf(network).label;
  const logo = props.value === ALL_NETWORKS ? undefined : chainOf(props.value).logo;
  const options = [ALL_NETWORKS, ...networksOf(props.rows)].map((network) => ({
    value: network,
    label: labelOf(network),
    lead: lead(network),
  }));
  const trigger = (
    <Button size="sm">
      <span className={cls(styles.trail)}>
        {logo ? <Logo name={logo} /> : null}
        {labelOf(props.value)}
        <Icon name="chevron-down" size="sm" />
      </span>
    </Button>
  );
  return (
    <FilterMenu
      trigger={trigger}
      value={props.value}
      options={options}
      onChange={props.onChange}
      {...(props.defaultOpen ? { defaultOpen: true } : {})}
    />
  );
}
