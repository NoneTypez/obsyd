import { useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { ExportButton, useExportStill } from "../../ui/export/ExportButton";
import { DropdownMenu } from "../../ui/Menu";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { ConnectDialog } from "./ConnectDialog";
import { useExchangeRefresh } from "./card/use-balances";
import { startOf } from "./connect-start";
import { DisconnectDialog } from "./DisconnectDialog";
import styles from "./Exchanges.module.css";
import { ExchangesBody } from "./ExchangesBody";
import { connectable, type ExchangeInfo, infoOf } from "./exchanges-view";
import { ListRefresh } from "./RowMenu";
import type { ConnectStart } from "./use-connect";
import { useExchanges } from "./use-exchanges";

type Open =
  | { kind: "connect"; exchange: string; start?: ConnectStart; still?: boolean }
  | { kind: "disconnect"; exchange: string; still?: boolean };

/** Export (with the exchange export task) has no action yet (Q74); «Refresh balances» reads every exchange (E04);
 * «Connect exchange» asks which of the eight or of the enabled adapters (E09b). */
function HeadActions(props: {
  choices: ExchangeInfo[];
  refreshing: boolean;
  onRefresh: () => void;
  onConnect: (id: string) => void;
}) {
  const { t } = useT();
  const items = props.choices.map((e) => ({
    label: e.name,
    onSelect: () => props.onConnect(e.id),
  }));
  return (
    <PageActions>
      <ExportButton
        start={{ sets: ["exchanges"], focus: "exchanges" }}
        still={useExportStill("exchanges")}
      />
      <Button icon="refresh" loading={props.refreshing} onClick={props.onRefresh}>
        {t("ex.action.refresh")}
      </Button>
      <DropdownMenu
        trigger={
          <Button kind="primary" icon="plus">
            {t("ex.action.connectNew")}
          </Button>
        }
        items={items}
      />
    </PageActions>
  );
}

/**
 * The exchanges screen (EX-01, EX-02, E02): the eight exchanges with their status, accounts, own-address coverage
 * and balance; connecting with a key check and disconnecting. While the sources are silent the shell shows the
 * offline banner above.
 */
export function ExchangesPage() {
  const service = useService("exchanges");
  const dev = useService("dev");
  const preset = dev?.exchanges;
  const { load, retry, reload } = useExchanges(service);
  const [open, setOpen] = useState<Open | null>(() => {
    if (preset?.connect) {
      const { exchange } = preset.connect;
      return { kind: "connect", exchange, start: startOf(preset.connect), still: true };
    }
    return preset?.disconnect
      ? { kind: "disconnect", exchange: preset.disconnect, still: true }
      : null;
  });
  const all = useExchangeRefresh(service, null, reload);
  const one = (exchange: string | null) => {
    if (service) void service.refresh(exchange).then(reload, () => undefined);
  };
  useReadyHold(load.kind === "loading" && service !== undefined && dev?.state !== "loading");
  const connect = (exchange: string) => setOpen({ kind: "connect", exchange });
  const close = () => {
    setOpen(null);
    reload();
  };
  const list = load.kind === "ready" ? load.list : null;
  const info = open ? infoOf(list, open.exchange) : undefined;
  return (
    <>
      <HeadActions
        choices={connectable(list)}
        refreshing={all.busy}
        onRefresh={all.run}
        onConnect={connect}
      />
      <section className={cls(styles.main)}>
        <ListRefresh.Provider value={one}>
          <ExchangesBody
            load={load}
            onRetry={retry}
            onConnect={connect}
            onDisconnect={(exchange) => setOpen({ kind: "disconnect", exchange })}
            menuOpen={preset?.menu}
          />
        </ListRefresh.Provider>
      </section>
      {open?.kind === "connect" && info ? (
        <ConnectDialog
          info={info}
          service={service}
          start={open.start}
          still={open.still === true}
          onClose={close}
        />
      ) : null}
      {open?.kind === "disconnect" && info ? (
        <DisconnectDialog
          info={info}
          service={service}
          still={open.still === true}
          onClose={close}
        />
      ) : null}
    </>
  );
}
