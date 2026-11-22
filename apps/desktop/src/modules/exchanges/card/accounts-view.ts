import type { AccountRow, KeyRights } from "../../../core/exchanges-service";

/** The search of the accounts tab: the label or the UID holds the typed text, whatever its case. */
export function findAccounts(rows: readonly AccountRow[], query: string): AccountRow[] {
  const text = query.trim().toLowerCase();
  if (!text) return [...rows];
  return rows.filter(
    (row) => row.label.toLowerCase().includes(text) || (row.uid ?? "").toLowerCase().includes(text),
  );
}

export type RightName = "read" | "trade" | "withdraw";

const RIGHTS: readonly [RightName, (rights: KeyRights) => boolean | null][] = [
  ["read", (rights) => rights.read],
  ["trade", (rights) => rights.spot],
  ["withdraw", (rights) => rights.withdraw],
];

/** The pills of the rights cell: the allowed rights only; withdrawal is a caution (the reference). */
export function cellRights(rights: KeyRights): { right: RightName; caution: boolean }[] {
  return RIGHTS.filter(([, of]) => of(rights) === true).map(([right]) => ({
    right,
    caution: right === "withdraw",
  }));
}

export type RightState = "on" | "off" | "unknown";

/** The rows of «Rights of …»: allowed, not allowed, or not reported by the exchange (Gate, HTX; Q74). */
export function rightStates(rights: KeyRights): { right: RightName; state: RightState }[] {
  return RIGHTS.map(([right, of]) => {
    const value = of(rights);
    return { right, state: value === null ? "unknown" : value ? "on" : "off" };
  });
}
