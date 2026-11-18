import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";

export interface SelectionState {
  ids: ReadonlySet<string>;
  toggle: (id: string) => void;
  setAll: (ids: Iterable<string>) => void;
  /** Select this row and nothing else (a menu opened on an unselected row does this). */
  only: (id: string) => void;
  clear: () => void;
  /** Forget ids that are no longer in the data; the rest stay. */
  retain: (ids: Iterable<string>) => void;
}

export type SelectionStore = StoreApi<SelectionState>;

function same(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id));
}

/**
 * The selected rows of one table: the single source of truth for the row menu, dialogs and the selection bar.
 * A page creates it, hands it to `Table` and reads the same store elsewhere. Every change makes a new Set,
 * and a change that leaves the same ids does not notify anybody.
 */
export function createSelectionStore(): SelectionStore {
  return createStore<SelectionState>((set, get) => {
    const write = (next: Set<string>) => {
      if (!same(get().ids, next)) set({ ids: next });
    };
    return {
      ids: new Set<string>(),
      toggle: (id) => {
        const next = new Set(get().ids);
        if (!next.delete(id)) next.add(id);
        write(next);
      },
      setAll: (ids) => write(new Set(ids)),
      only: (id) => write(new Set([id])),
      clear: () => write(new Set()),
      retain: (ids) => {
        const keep = new Set(ids);
        write(new Set([...get().ids].filter((id) => keep.has(id))));
      },
    };
  });
}

/** The selected ids of a store, re-rendering the caller when they change. */
export function useSelection(store: SelectionStore): ReadonlySet<string> {
  return useStore(store, (state) => state.ids);
}
