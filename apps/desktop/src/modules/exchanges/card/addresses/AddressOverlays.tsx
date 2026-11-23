import type { DepositAddressList, DepositsService } from "../../../../core/deposits-service";
import type { ExchangeInfo } from "../../exchanges-view";
import { AddressDialog } from "./AddressDialog";
import type { AddressOverlay } from "./address-overlays";
import { isWaiting } from "./addresses-view";
import { ClearDialog } from "./ClearDialog";
import { CsvDialog } from "./CsvDialog";
import { PullDialog } from "./PullDialog";
import { SkippedDrawer } from "./SkippedDrawer";

/** The dialogs and the drawer of the addresses tab; a change reads the list again. */
export function AddressOverlays(props: {
  open: AddressOverlay | null;
  info: ExchangeInfo;
  list: DepositAddressList;
  service: DepositsService | undefined;
  still: boolean;
  onOpen: (overlay: AddressOverlay | null) => void;
  onChanged: () => void;
}) {
  const { open, info, service, still } = props;
  const close = () => props.onOpen(null);
  const common = { service, exchange: info.id, still, onClose: close };
  if (!open) return null;
  switch (open.kind) {
    case "edit":
      return (
        <AddressDialog
          {...common}
          list={props.list}
          row={open.row}
          preset={open.preset}
          onSaved={props.onChanged}
        />
      );
    case "csv":
      return <CsvDialog {...common} start={open.start} onImported={props.onChanged} />;
    case "pull":
      return (
        <PullDialog
          {...common}
          name={info.name}
          onPulled={props.onChanged}
          onCsv={() => props.onOpen({ kind: "csv" })}
        />
      );
    case "skipped":
      return (
        <SkippedDrawer
          rows={open.empty ? [] : props.list.rows.filter(isWaiting)}
          still={still}
          onClose={close}
          onSet={(row) => props.onOpen({ kind: "edit", row })}
        />
      );
    case "clear":
      return <ClearDialog {...common} ids={open.ids} onCleared={props.onChanged} />;
  }
}
