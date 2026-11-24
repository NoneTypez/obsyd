import { useNavigate } from "react-router";
import type { ExchangesService } from "../../../core/exchanges-service";
import { TransferDialog } from "../../../ui/transfer/TransferDialog";
import { DisconnectDialog } from "../DisconnectDialog";
import type { ExchangeInfo } from "../exchanges-view";
import { RemoveAccountDialog } from "./RemoveAccountDialog";
import { RightsDialog } from "./RightsDialog";
import { SubaccountDialog } from "./SubaccountDialog";
import type { CardOverlay } from "./use-card-overlays";

/** The dialogs of the card; a change reads the accounts again, a disconnect leaves for the list. */
export function CardOverlays(props: {
  open: CardOverlay | null;
  info: ExchangeInfo;
  service: ExchangesService | undefined;
  still: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const { open, info, service, still } = props;
  if (!open) return null;
  const changed = () => {
    props.onClose();
    props.onChanged();
  };
  const common = { info, service, still, onClose: props.onClose };
  switch (open.kind) {
    case "transfer":
      return (
        <TransferDialog
          direction={open.direction}
          exchange={info.id}
          walletIds={open.walletIds}
          start={still ? {} : undefined}
          onClose={props.onClose}
          returnFocus={() => open.opener}
          onReview={(batch) => navigate("/wallets/batch", { state: { batch } })}
        />
      );
    case "add":
      return <SubaccountDialog {...common} mode="add" start={open.start} onDone={changed} />;
    case "keys":
      return <SubaccountDialog {...common} mode="keys" id={open.row.id} onDone={changed} />;
    case "rights":
      return <RightsDialog row={open.row} still={still} onClose={props.onClose} />;
    case "remove":
      return <RemoveAccountDialog {...common} row={open.row} onRemoved={changed} />;
    case "disconnect":
      return <DisconnectDialog {...common} onDisconnected={() => navigate("/exchanges")} />;
  }
}
