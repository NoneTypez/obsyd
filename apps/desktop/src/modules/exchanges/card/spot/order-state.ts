import { formatTokenAmount, formatUsdRaw } from "../../../../core/format";
import type { Lang } from "../../../../core/i18n/lang";
import type { OrderQuote, OrderRequest, OrderSide, OrderType } from "../../../../core/spot-service";

/** The fields of the order form as typed. The price is kept while the type is «Market» (the field shows the word
 * «Market»), so switching to «Limit» brings it back; the amount never changes with the type (criterion 1). */
export interface OrderFields {
  accountId: string;
  base: string;
  side: OrderSide;
  kind: OrderType;
  amount: string;
  price: string;
}

export type QuoteState =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "ready"; quote: OrderQuote }
  | { kind: "failed"; error: unknown };

export type OrderPhase =
  | { kind: "form" }
  | { kind: "placing" }
  | { kind: "refused"; error: unknown }
  | { kind: "done"; filled: boolean };

/** How a reference state starts the dialog (the stub core): its fields, its figures, maybe its result. */
export interface OrderStart {
  fields: OrderRequest;
  quote: OrderQuote;
  done?: boolean;
}

export const USDT = "USDT";
const PLAIN = /^\d+(\.\d+)?$/;

export function emptyFields(accountId: string, base: string): OrderFields {
  return { accountId, base, side: "sell", kind: "market", amount: "", price: "" };
}

export function fieldsOf(request: OrderRequest): OrderFields {
  return { ...request, price: request.price ?? "" };
}

/** «Market» / «Limit»: only the type changes; the amount and the price stay as typed. */
export function switchKind(fields: OrderFields, kind: OrderType): OrderFields {
  return { ...fields, kind };
}

/** A positive plain decimal. */
export function isAmount(text: string): boolean {
  return PLAIN.test(text.trim()) && /[1-9]/.test(text);
}

/** The request of the form, or `null` while it is incomplete. */
export function requestOf(fields: OrderFields): OrderRequest | null {
  if (!fields.accountId || !fields.base || !isAmount(fields.amount)) return null;
  const limit = fields.kind === "limit";
  if (limit && !isAmount(fields.price)) return null;
  const amount = fields.amount.trim();
  return {
    accountId: fields.accountId,
    base: fields.base,
    side: fields.side,
    kind: fields.kind,
    amount,
    price: limit ? fields.price.trim() : null,
  };
}

/** The pairs of the form: every asset of the tab against USDT. */
export function pairsOf(assets: string[]): { value: string; label: string }[] {
  return assets
    .filter((asset) => asset !== USDT)
    .map((asset) => ({ value: asset, label: `${asset} / ${USDT}` }));
}

const CENTS: Intl.NumberFormatOptions = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

export function usdText(lang: Lang, value: { raw: string; decimals: number }): string {
  return formatUsdRaw(lang, value.raw, value.decimals, CENTS);
}

/** «4,120.2 ARB»: what the account has free when the order does not fit (`ex.ord.error`). */
export function availableText(lang: Lang, quote: OrderQuote): string {
  const { raw, decimals } = quote.available;
  return `${formatTokenAmount(lang, raw, decimals)} ${quote.availableAsset}`;
}

/** The amount as typed, with group separators: «1,000 ARB». */
export function amountText(lang: Lang, fields: OrderFields): string {
  const [whole = "0", fraction = ""] = fields.amount.trim().split(".");
  return `${formatTokenAmount(lang, `${whole}${fraction}`, fraction.length)} ${fields.base}`;
}

/** Whether «Place order» may go: a complete form, a quote that fits and no order on its way. */
export function canPlace(fields: OrderFields, quote: QuoteState, phase: OrderPhase): boolean {
  const fits = quote.kind === "ready" && quote.quote.enough && !quote.quote.belowMin;
  return requestOf(fields) !== null && fits && phase.kind !== "placing";
}

/** The catalog sentence of a refusal: a silent exchange or node, anything else as one line (as W07, Q66). */
export function refusalKey(error: unknown): string {
  return error === "Unreachable" || error === "SidecarUnavailable" ? "rn.err.rpc" : "wl.error.text";
}
