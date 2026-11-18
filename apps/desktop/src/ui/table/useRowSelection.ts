import { useEffect } from "react";
import { createSelectionStore, type SelectionStore, useSelection } from "./selection";
import type { SelectAllState } from "./TableHead";
import type { RowSelection } from "./TableRow";

// A table without a selection still calls the hook (hooks cannot be conditional): it reads this empty store.
const NONE: SelectionStore = createSelectionStore();

/** What the table needs from a selection store: the header box, the state of each row and the count. */
export function useRowSelection(
  store: SelectionStore | undefined,
  allIds: string[],
  selectAllLabel: string,
) {
  const chosen = useSelection(store ?? NONE);
  // A deleted row must not stay selected.
  useEffect(() => store?.getState().retain(allIds), [store, allIds]);
  if (!store) return undefined;
  const count = allIds.filter((id) => chosen.has(id)).length;
  const selectAll: SelectAllState = {
    label: selectAllLabel,
    checked: allIds.length > 0 && count === allIds.length,
    indeterminate: count > 0 && count < allIds.length,
    onChange: () =>
      count === allIds.length ? store.getState().clear() : store.getState().setAll(allIds),
  };
  const row = (id: string): RowSelection => ({
    selected: chosen.has(id),
    toggle: () => store.getState().toggle(id),
    ensure: () => {
      if (!store.getState().ids.has(id)) store.getState().only(id);
    },
  });
  return { count, selectAll, row };
}
