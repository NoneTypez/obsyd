import { useEffect, useMemo, useRef, useState } from "react";
import type { DepositRow, DepositsService } from "../../../../core/deposits-service";
import type { CardPreset } from "../../../../core/stub/stub-exchange-card";
import { createSelectionStore } from "../../../../ui/table/selection";
import { compareValues } from "../../../../ui/table/sorting";
import { type AddressOverlay, presetOverlay } from "./address-overlays";
import { findAddresses, type Show, selectedIds, walletName } from "./addresses-view";
import { useAddresses } from "./use-addresses";

/** The rows in the order the table shows them: the reference selects the first three of that order. */
function shownOrder(
  rows: DepositRow[],
  sort: { id: string; desc: boolean } | undefined,
): DepositRow[] {
  if (sort?.id !== "wallet") return rows;
  const sign = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => sign * compareValues("text", walletName(a), walletName(b)));
}

/**
 * The state of the addresses tab: the list, the search and «All / Without address», the selection, the open
 * overlay. A reference state selects its rows and opens its overlay once the list is there.
 */
export function useAddressesTab(props: {
  service: DepositsService | undefined;
  exchange: string;
  preset: CardPreset | undefined;
  onChanged: () => void;
}) {
  const { preset } = props;
  const { load, retry, reload } = useAddresses(props.service, props.exchange);
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>(preset?.missing ? "missing" : "all");
  const [open, setOpen] = useState<AddressOverlay | null>(null);
  const selection = useMemo(() => createSelectionStore(), []);
  const list = load.kind === "ready" ? load.list : null;
  const rows = useMemo(
    () => (list ? findAddresses(list.rows, query, show) : []),
    [list, query, show],
  );
  const started = useRef(false);
  useEffect(() => {
    if (!list || started.current) return;
    started.current = true;
    const first = preset?.selected
      ? shownOrder(rows, preset.sort)
          .slice(0, 3)
          .map((r) => r.id)
      : [];
    if (first.length > 0) selection.getState().setAll(first);
    setOpen(presetOverlay(preset, list, first));
  }, [list, rows, preset, selection]);
  const changed = () => {
    selection.getState().clear();
    reload();
    props.onChanged();
  };
  const clear = (ids: string[]) => {
    const chosen = selectedIds(list?.rows ?? [], new Set(ids));
    if (chosen.length > 0) setOpen({ kind: "clear", ids: chosen });
  };
  const starts = {
    set: () => setOpen({ kind: "edit" }),
    csv: () => setOpen({ kind: "csv" }),
    pull: () => setOpen({ kind: "pull" }),
  };
  return {
    load,
    list,
    rows,
    retry,
    query,
    setQuery,
    show,
    setShow,
    open,
    setOpen,
    selection,
    changed,
    clear,
    starts,
  };
}
