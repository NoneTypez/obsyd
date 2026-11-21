import { formatTokenShort, formatUsdRaw } from "../../../core/format";
import type { Lang } from "../../../core/i18n/lang";
import type { TransferQuote, TransferRequest } from "../../../core/transfer-service";
import type { PanelToken } from "../../../core/wallets-service";
import { assetLabel, sortTokens, spansNetworks } from "../panel/panel-view";

/** An asset the wallet can send: a native coin or a listed token on one network (`value` = `network|asset`). */
export interface SendAsset {
  value: string;
  network: string;
  asset: string;
  label: string;
}

export interface SendFields {
  to: string;
  /** The `value` of the chosen asset. */
  asset: string;
  amount: string;
}

/** The dialog: the form, the core signing, the hash of the sent transaction, or a refusal. */
export type SendPhase =
  | { kind: "form" }
  | { kind: "signing" }
  | { kind: "sent"; hash: string; amount: string; asset: string }
  | { kind: "refused"; error: unknown };

export type QuoteState =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "ready"; quote: TransferQuote }
  | { kind: "failed"; error: unknown };

/** A reference state opens the dialog with these (the stub core); the focus stays off the controls then. */
export interface SendStart {
  fields: SendFields;
  assets?: SendAsset[];
  quote?: QuoteState;
  phase?: SendPhase;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const AMOUNT = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const CONTRACT = /^0x[0-9a-fA-F]{40}$/;

/**
 * The held assets by value. A token without a listed symbol (shown as its contract) is left out: the core sends
 * only native coins and listed tokens.
 */
export function sendAssets(tokens: readonly PanelToken[]): SendAsset[] {
  const several = spansNetworks(tokens);
  return sortTokens(tokens)
    .filter((token) => !CONTRACT.test(token.asset))
    .map((token) => ({
      value: `${token.network}|${token.asset}`,
      network: token.network,
      asset: token.asset,
      label: assetLabel(token, several),
    }));
}

/** The address field shows its error once something is typed that is not an EVM address. */
export function addressInvalid(to: string): boolean {
  const text = to.trim();
  return text !== "" && !ADDRESS.test(text);
}

/** What the core is asked, or `null` while the form is not complete; the core judges the rest (decimals, funds). */
export function requestOf(
  walletId: string,
  assets: readonly SendAsset[],
  fields: SendFields,
): TransferRequest | null {
  const to = fields.to.trim();
  const amount = fields.amount.trim();
  const asset = assets.find((option) => option.value === fields.asset);
  const positive = /[1-9]/.test(amount);
  if (!asset || !ADDRESS.test(to) || !AMOUNT.test(amount) || !positive) return null;
  return { walletId, network: asset.network, asset: asset.asset, to, amount };
}

const CENTS: Intl.NumberFormatOptions = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

/** «0.0004 ETH · $1.37»: the worst-case fee in the native coin and in dollars. */
export function feeText(lang: Lang, quote: TransferQuote): string {
  const coin = formatTokenShort(lang, quote.fee.raw, quote.fee.decimals);
  const usd = formatUsdRaw(lang, quote.feeUsd.raw, quote.feeUsd.decimals, CENTS);
  return `${coin} ${quote.symbol} · ${usd}`;
}

/** The amount plus the fee: one figure for the native coin, two assets for a token. */
export function totalText(lang: Lang, quote: TransferQuote, amount: string, asset: string): string {
  if (quote.total) {
    return `${formatTokenShort(lang, quote.total.raw, quote.total.decimals)} ${quote.symbol}`;
  }
  const fee = formatTokenShort(lang, quote.fee.raw, quote.fee.decimals);
  return `${amount.trim()} ${asset} + ${fee} ${quote.symbol}`;
}

/** The catalog sentence of a refusal: a silent node or sidecar, or anything else (Q66). */
export function refusalKey(error: unknown): string {
  return error === "NetworkUnavailable" || error === "SidecarUnavailable"
    ? "rn.err.rpc"
    : "wl.error.text";
}
