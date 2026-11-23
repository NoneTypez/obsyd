import { useId } from "react";
import type { SpotRow, SpotService } from "../../../../core/spot-service";
import type { SalePreset } from "../../../../core/stub/spot-presets";
import { Dialog } from "../../../../ui/Dialog";
import { useSellView } from "./SellViews";
import { runKind } from "./sell-state";
import { useSale } from "./use-sale";

export interface SellDialogProps {
  service: SpotService;
  exchange: string;
  rows: SpotRow[];
  assets: string[];
  preset?: SalePreset | undefined;
  onClose: () => void;
  /** After a run (the tab reads its assets again and clears the selection). */
  onSold: () => void;
}

/**
 * «Sell selected tokens» (EX-11, E07): one dialog from the choice to the result, so the focus returns to the tab
 * when it closes. The core plans one order per asset and account; the person types their number. While the
 * orders go, only «Stop» ends it.
 */
export function SellDialog(props: SellDialogProps) {
  const id = useId();
  const sale = useSale(props);
  const { step } = sale;
  const ran = step.kind === "run";
  const going = ran && runKind(step.statuses, step.report) === "progress";
  const close = () => {
    if (ran) props.onSold();
    props.onClose();
  };
  const view = useSellView(sale, id, close);
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !going && close()}
      size={view.size}
      icon={view.icon}
      title={view.title}
      body={view.body}
      autoFocus={props.preset === undefined}
      footer={view.footer}
    >
      {view.content}
    </Dialog>
  );
}
