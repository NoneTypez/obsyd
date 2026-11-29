import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { ExchangesService } from "../../../core/exchanges-service";
import { useService } from "../../../core/services";
import type { CardPreset } from "../../../core/stub/stub-exchange-card";
import { useReadyHold } from "../../../ui/ReadySignal";
import type { ExchangeInfo } from "../exchanges-view";
import { AccountsBody, AccountsToolbar } from "./AccountsTab";
import { BalancesBody, BalancesToolbar } from "./BalancesTab";
import { cardPath } from "./card-route";
import { useAccountBalances } from "./use-balances";
import type { CardOverlay } from "./use-card-overlays";
import type { AccountsLoad } from "./use-exchange-card";

/** «Refresh balances» of the card: busy while the core reads the exchange. */
export interface CardRefresh {
  busy: boolean;
  run: () => void;
}

/** The accounts tab: search, «Refresh balances», «Add subaccount keys» and the table; a row opens its dialogs. */
export function AccountsPanel(props: {
  load: AccountsLoad;
  info: ExchangeInfo;
  preset: CardPreset | undefined;
  refresh: CardRefresh;
  onRetry: () => void;
  onOpen: (overlay: CardOverlay) => void;
}) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { preset, onOpen } = props;
  return (
    <>
      <AccountsToolbar
        query={query}
        onQuery={setQuery}
        refreshing={props.refresh.busy}
        onRefresh={props.refresh.run}
        onAdd={props.info.own ? undefined : () => onOpen({ kind: "add" })}
      />
      <AccountsBody
        load={props.load}
        query={query}
        passphrase={props.info.passphrase}
        onRetry={props.onRetry}
        sort={preset?.tab === undefined ? preset?.sort : undefined}
        menuOpen={preset?.overlay === "acc-menu" ? preset.target : undefined}
        actions={{
          rights: (row) => onOpen({ kind: "rights", row }),
          keys: (row) => onOpen({ kind: "keys", row }),
          remove: (row) =>
            onOpen(row.kind === "main" ? { kind: "disconnect" } : { kind: "remove", row }),
          ...(props.info.own
            ? {}
            : { addresses: () => navigate(cardPath(props.info.id, "addresses")) }),
        }}
      />
    </>
  );
}

/** The balances tab (E04): the assets of one account, the main one first; read again after each refresh
 * (`version`). */
export function BalancesPanel(props: {
  accounts: AccountsLoad;
  service: ExchangesService | undefined;
  preset: CardPreset | undefined;
  refresh: CardRefresh;
  version: number;
}) {
  const dev = useService("dev");
  const [query, setQuery] = useState("");
  const rows = props.accounts.kind === "ready" ? props.accounts.rows : [];
  const [chosen, setChosen] = useState<string | null>(null);
  const account = chosen ?? rows[0]?.id ?? null;
  const { load, retry, reload } = useAccountBalances(props.service, account);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new version reads the balances again
  useEffect(() => {
    if (props.version > 0) reload();
  }, [props.version]);
  useReadyHold(load.kind === "loading" && props.service !== undefined && dev?.state !== "loading");
  return (
    <>
      <BalancesToolbar
        query={query}
        onQuery={setQuery}
        accounts={rows}
        account={account}
        onAccount={setChosen}
        refreshing={props.refresh.busy}
        onRefresh={props.refresh.run}
      />
      <BalancesBody
        load={load}
        query={query}
        onRetry={retry}
        sort={props.preset?.tab === "balances" ? props.preset.sort : undefined}
      />
    </>
  );
}
