import type { AddressRefusal, CsvReason, DepositRow } from "../../../../core/deposits-service";

/** «All» or «Without address» (prototype `owner=all|missing`). */
export type Show = "all" | "missing";

/** The wallet of a row: its label, else its address (a wallet without a label, W02). */
export function walletName(row: DepositRow): string {
  return row.wallet || row.walletAddress;
}

/** A wallet bound to the account still without an address: it is skipped in deposits. */
export function isWaiting(row: DepositRow): boolean {
  return row.address === null;
}

export function waitingCount(rows: readonly DepositRow[]): number {
  return rows.filter(isWaiting).length;
}

/** The wallets of the rows `ids`, once each, in the order of the rows: what a deposit of the selection acts on. */
export function walletsOf(rows: readonly DepositRow[], ids: readonly string[]): string[] {
  const chosen = rows.filter((row) => ids.includes(row.id)).map((row) => row.walletId);
  return [...new Set(chosen)];
}

/** The rows the tab shows: the chosen part, then the search over the wallet's name and address. */
export function findAddresses(
  rows: readonly DepositRow[],
  query: string,
  show: Show,
): DepositRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (show === "all" || isWaiting(row)) &&
      (needle === "" ||
        walletName(row).toLowerCase().includes(needle) ||
        row.walletAddress.toLowerCase().includes(needle)),
  );
}

/** The selected rows «Clear addresses» changes: those that still have an address. */
export function selectedIds(rows: readonly DepositRow[], selected: ReadonlySet<string>): string[] {
  return rows.filter((row) => selected.has(row.id) && !isWaiting(row)).map((row) => row.id);
}

export function csvReasonKey(reason: CsvReason): string {
  return `ex.csv.reason.${reason}`;
}

/** The sentence under the address field: the owner of a taken address, else the one general line (Q78). */
export function refusalText(refusal: unknown): { key: string; vars: Record<string, string> } {
  const taken = refusal as Partial<AddressRefusal> | null;
  if (taken?.reason === "Taken" && typeof taken.wallet === "string") {
    return { key: "ex.ae.dup", vars: { wallet: taken.wallet } };
  }
  return { key: "wl.error.text", vars: {} };
}
