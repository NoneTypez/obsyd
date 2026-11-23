import type { SpotRow, SpotService } from "../../../../core/spot-service";
import type { CardPreset } from "../../../../core/stub/stub-exchange-card";
import type { AccountsLoad } from "../use-exchange-card";
import { OrderDialog } from "./OrderDialog";
import { SellDialog } from "./SellDialog";
import type { SpotOpen } from "./use-spot-tab";

/** The open dialog of the spot tab: the order (on an asset) or the sale of the chosen assets. */
export function SpotOverlays(props: {
  open: SpotOpen;
  service: SpotService;
  exchange: string;
  rows: SpotRow[];
  accounts: AccountsLoad;
  preset: CardPreset | undefined;
  onClose: () => void;
  onSold: () => void;
}) {
  const { open, preset } = props;
  if (open.kind === "order") {
    const accounts = props.accounts.kind === "ready" ? props.accounts.rows : [];
    return (
      <OrderDialog
        service={props.service}
        accounts={accounts.map((a) => ({ value: a.id, label: a.label }))}
        assets={props.rows.map((row) => row.asset)}
        asset={open.asset}
        start={preset?.order}
        onClose={props.onClose}
        onPlaced={props.onSold}
      />
    );
  }
  return (
    <SellDialog
      service={props.service}
      exchange={props.exchange}
      rows={props.rows}
      assets={open.assets}
      preset={preset?.sale}
      onClose={props.onClose}
      onSold={props.onSold}
    />
  );
}
