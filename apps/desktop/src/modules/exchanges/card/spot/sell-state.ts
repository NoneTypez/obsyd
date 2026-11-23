import type {
  SaleMode,
  SalePreview,
  SaleReport,
  SaleRequest,
  SaleStatus,
  SpotRow,
} from "../../../../core/spot-service";
import { isAmount } from "./order-state";

/** One asset of the sale as the person sets it: all that is free, or a part (a quantity over every account). */
export interface SellItem {
  asset: string;
  accounts: number;
  amount: SpotRow["amount"];
  mode: SaleMode;
  /** The quantity of a part, as typed. */
  quantity: string;
}

/** The steps of the sale: choose, review (the core's preview), confirm by the number of orders, run. */
export type SaleStep =
  | { kind: "config" }
  | { kind: "preview"; preview: SalePreview | null; error?: unknown }
  | { kind: "confirm"; preview: SalePreview; typed: string; retry: boolean; error?: unknown }
  | {
      kind: "run";
      preview: SalePreview;
      statuses: Record<string, SaleStatus>;
      report: SaleReport | null;
    };

/** Half of an amount, as plain text with the digits it has (the reference «Part» of JUP: 5,000 → 2,500). */
export function halfOf(amount: SpotRow["amount"]): string {
  const value = BigInt(amount.raw) * 5n;
  const digits = value.toString().padStart(amount.decimals + 2, "0");
  const point = digits.length - (amount.decimals + 1);
  const text = `${digits.slice(0, point)}.${digits.slice(point)}`.replace(/\.?0+$/, "");
  return text === "" ? "0" : text;
}

/** The chosen assets in the order of the rows, each «All» unless a reference state sells part of it. */
export function itemsOf(
  rows: SpotRow[],
  assets: string[],
  parts: Record<string, string> = {},
): SellItem[] {
  return rows
    .filter((row) => assets.includes(row.asset))
    .map((row) => {
      const part = parts[row.asset];
      const base = { asset: row.asset, accounts: row.accounts, amount: row.amount };
      return part
        ? { ...base, mode: "part", quantity: part }
        : { ...base, mode: "all", quantity: halfOf(row.amount) };
    });
}

/** The sale request of the items, or `null` while a part has no quantity. */
export function saleRequestOf(exchange: string, items: SellItem[]): SaleRequest | null {
  if (items.some((item) => item.mode === "part" && !isAmount(item.quantity))) return null;
  return {
    exchange,
    items: items.map((item) => ({
      asset: item.asset,
      mode: item.mode,
      quantity: item.mode === "part" ? item.quantity.trim() : null,
    })),
  };
}

/** Every asset of the preview queued (the run step before the first event). */
export function queued(preview: SalePreview): Record<string, SaleStatus> {
  return Object.fromEntries(preview.rows.map((row) => [row.asset, "queued" as const]));
}

/** The statuses of a reference run, by the assets of the preview. */
export function statusesOf(preview: SalePreview, list: SaleStatus[]): Record<string, SaleStatus> {
  return Object.fromEntries(preview.rows.map((row, i) => [row.asset, list[i] ?? "queued"]));
}

/** «2 of 5 done»: the sold and failed assets. */
export function doneCount(statuses: Record<string, SaleStatus>): number {
  return Object.values(statuses).filter((status) => status === "sold" || status === "failed")
    .length;
}

/** How the run step stands: going, ended with failures, ended. */
export function runKind(
  statuses: Record<string, SaleStatus>,
  report: SaleReport | null,
): "progress" | "partial" | "done" {
  const values = Object.values(statuses);
  const ended =
    report !== null || values.every((status) => status === "sold" || status === "failed");
  if (!ended) return "progress";
  return values.includes("failed") ? "partial" : "done";
}

/** The failed orders of a run: the core's count, or (a reference state) one per failed asset. */
export function failedOrders(
  statuses: Record<string, SaleStatus>,
  report: SaleReport | null,
): number {
  return (
    report?.failedOrders ?? Object.values(statuses).filter((status) => status === "failed").length
  );
}

/** The preview of «Retry failed»: the failed assets, their number of orders. */
export function retryPreview(
  preview: SalePreview,
  statuses: Record<string, SaleStatus>,
  orders: number,
): SalePreview {
  const rows = preview.rows.filter((row) => statuses[row.asset] === "failed");
  const cents = rows.reduce((sum, row) => sum + centsOf(row.proceeds) - centsOf(row.fee), 0n);
  return { rows, skipped: [], orders, net: { raw: cents.toString(), decimals: 2 } };
}

/** An exact USD value in whole cents (half a cent up), for sums shown in cents. */
function centsOf(value: { raw: string; decimals: number }): bigint {
  const raw = BigInt(value.raw);
  if (value.decimals <= 2) return raw * 10n ** BigInt(2 - value.decimals);
  const unit = 10n ** BigInt(value.decimals - 2);
  return (raw + unit / 2n) / unit;
}
