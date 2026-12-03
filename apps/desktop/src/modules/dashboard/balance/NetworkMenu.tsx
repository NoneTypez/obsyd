import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { CHAIN_ORDER, chainOf } from "../../../ui/brand/chains";
import { Logo } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { FilterMenu } from "../../../ui/FilterMenu";
import { Icon } from "../../../ui/Icon";
import styles from "../Dashboard.module.css";
import { ALL_NETWORKS } from "../use-dashboard-data";

function lead(network: string) {
  const logo = network === ALL_NETWORKS ? undefined : chainOf(network).logo;
  return logo ? <Logo name={logo} className={styles.menuLogo} /> : <Icon name="layout" size="sm" />;
}

/**
 * The network of the chart (DB-04): «All networks» and the six families of the reference. An own EVM network is
 * part of «EVM», as the reference lists no network of its own here. The button shows the chosen one with its logo.
 */
export function NetworkMenu(props: {
  value: string;
  onChange: (network: string) => void;
  defaultOpen?: boolean | undefined;
}) {
  const { t } = useT();
  const labelOf = (network: string) =>
    network === ALL_NETWORKS ? t("dash.balance.network.all") : chainOf(network).label;
  const options = [ALL_NETWORKS, ...CHAIN_ORDER].map((network) => ({
    value: network,
    label: labelOf(network),
    lead: lead(network),
  }));
  const trigger = (
    <Button size="sm">
      <span className={cls(styles.trail)}>
        {props.value === ALL_NETWORKS ? null : lead(props.value)}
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
