import { useService } from "../../../../core/services";
import type { CardPreset } from "../../../../core/stub/stub-exchange-card";
import { cls } from "../../../../ui/cls";
import { useReadyHold } from "../../../../ui/ReadySignal";
import type { ExchangeInfo } from "../../exchanges-view";
import cardStyles from "../Card.module.css";
import { AddressesEmpty, AddressesError, AddressesLoading, AddressesToolbar } from "./AddressesTab";
import { AddressesTable } from "./AddressesTable";
import { AddressOverlays } from "./AddressOverlays";
import { waitingCount, walletsOf } from "./addresses-view";
import { useAddressesTab } from "./use-addresses-tab";

/**
 * The deposit addresses tab (EX-04…EX-07, E05): search, «All / Without address», the skipped wallets, «Set
 * address», «Import CSV», «Pull via API», the table with its selection bar and row menu. A change reads the list
 * and the card's summary («Wallets with own address») again.
 */
export function AddressesPanel(props: {
  info: ExchangeInfo;
  preset: CardPreset | undefined;
  onChanged: () => void;
  /** «Deposit to exchange» of the selection: the wallets of the chosen rows (E06). */
  onDeposit: (walletIds: string[]) => void;
}) {
  const preset = props.preset?.tab === "addresses" ? props.preset : undefined;
  const service = useService("deposits");
  const dev = useService("dev");
  const tab = useAddressesTab({
    service,
    exchange: props.info.id,
    preset,
    onChanged: props.onChanged,
  });
  const { load, list } = tab;
  useReadyHold(load.kind === "loading" && service !== undefined && dev?.state !== "loading");
  const empty = list !== null && list.rows.length === 0;
  return (
    <>
      <AddressesToolbar
        query={tab.query}
        onQuery={tab.setQuery}
        show={tab.show}
        onShow={tab.setShow}
        waiting={list && !empty ? waitingCount(list.rows) : null}
        onSkipped={() => tab.setOpen({ kind: "skipped" })}
        starts={tab.starts}
      />
      {load.kind === "loading" ? <AddressesLoading /> : null}
      {load.kind === "error" ? <AddressesError onRetry={tab.retry} /> : null}
      {empty ? <AddressesEmpty starts={tab.starts} /> : null}
      {list && !empty ? (
        <div className={cls(cardStyles.table, cardStyles.flush)}>
          <AddressesTable
            rows={tab.rows}
            selection={tab.selection}
            actions={{
              edit: (row) => tab.setOpen({ kind: "edit", row }),
              clear: tab.clear,
              deposit: (ids) => props.onDeposit(walletsOf(list.rows, ids)),
            }}
            sort={preset?.sort}
            menuOpen={preset?.overlay === "addr-menu" ? preset.target : undefined}
          />
        </div>
      ) : null}
      {list ? (
        <AddressOverlays
          open={tab.open}
          info={props.info}
          list={list}
          service={service}
          still={preset?.overlay !== undefined}
          onOpen={tab.setOpen}
          onChanged={tab.changed}
        />
      ) : null}
    </>
  );
}
