import type { SortingState } from "@tanstack/react-table";

/** How a column's values are compared: money is `bigint`, counts are `number`, labels are `text`. */
export type SortKind = "text" | "number" | "bigint";

export type SortValue = string | number | bigint;

// Case and accents do not decide the order of labels; the browser's collation does.
const collator = new Intl.Collator(undefined, { sensitivity: "base" });

function order(a: number | bigint, b: number | bigint): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** Ascending comparison of two values of one column. Direction is applied by the table, never here. */
export function compareValues(kind: SortKind, a: SortValue, b: SortValue): number {
  if (kind === "text") return collator.compare(String(a), String(b));
  if (kind === "bigint") return order(BigInt(a), BigInt(b));
  return order(Number(a), Number(b));
}

/** One click on a header: none → ascending → descending → none. Sorting is by one column at a time. */
export function cycleSort(state: SortingState, id: string): SortingState {
  const current = state.find((entry) => entry.id === id);
  if (!current) return [{ id, desc: false }];
  return current.desc ? [] : [{ id, desc: true }];
}
