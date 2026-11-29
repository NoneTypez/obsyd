import type { ReactElement } from "react";
import { useNavigate } from "react-router";
import type { ExchangesService } from "../../../core/exchanges-service";
import { useT } from "../../../core/i18n/I18nProvider";
import type { CardPreset } from "../../../core/stub/stub-exchange-card";
import { Tabs } from "../../../ui/Tabs";
import type { ExchangeInfo } from "../exchanges-view";
import { AddressesPanel } from "./addresses/AddressesPanel";
import styles from "./Card.module.css";
import { AccountsPanel, BalancesPanel, type CardRefresh } from "./CardPanels";
import { type CardTab, cardPath, cardTabs } from "./card-route";
import { SpotPanel } from "./spot/SpotPanel";
import type { CardOverlay } from "./use-card-overlays";
import type { AccountsLoad } from "./use-exchange-card";

/** The tabs of the card: «Accounts» (E03), «Balances» (E04), «Deposit addresses» (E05) and «Spot» (E07), the first
 * two only for an own exchange (E09b); the route names the open one, and choosing a tab changes the route. */
export function CardTabs(props: {
  tab: CardTab;
  info: ExchangeInfo;
  accounts: AccountsLoad;
  service: ExchangesService | undefined;
  preset: CardPreset | undefined;
  refresh: CardRefresh;
  version: number;
  onRetry: () => void;
  onOpen: (overlay: CardOverlay) => void;
  /** A change of the addresses: the summary reads its counts again. */
  onChanged: () => void;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const { info, preset, refresh } = props;
  const panels: Partial<Record<CardTab, ReactElement>> = {
    accounts: (
      <AccountsPanel
        load={props.accounts}
        info={info}
        preset={preset}
        refresh={refresh}
        onRetry={props.onRetry}
        onOpen={props.onOpen}
      />
    ),
    balances: (
      <BalancesPanel
        accounts={props.accounts}
        service={props.service}
        preset={preset}
        refresh={refresh}
        version={props.version}
      />
    ),
    addresses: (
      <AddressesPanel
        info={info}
        preset={preset}
        onChanged={props.onChanged}
        onDeposit={(walletIds) =>
          props.onOpen({ kind: "transfer", direction: "deposit", walletIds })
        }
      />
    ),
    spot: <SpotPanel info={info} accounts={props.accounts} preset={preset} />,
  };
  const tabs = cardTabs(info).map((value) => ({
    value,
    label: t(`ex.tab.${value}`),
    content: value === props.tab ? (panels[value] ?? null) : null,
  }));
  const choose = (value: string) => {
    const next = cardTabs(info).find((working) => working === value);
    if (next) navigate(cardPath(info.id, next));
  };
  return (
    <Tabs
      label={info.name}
      tabs={tabs}
      value={props.tab}
      onValueChange={choose}
      className={styles.body}
      panelClassName={styles.panel}
    />
  );
}
