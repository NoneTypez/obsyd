import { formatTokenAmount } from "../../core/format";
import type { Lang } from "../../core/i18n/lang";
import type { TransferDirection, TransferPlan, TransferToken } from "../../core/transfers-service";

// What the transfer dialog says (EX-08, EX-09; E06): the words around the numbers the core decided. Nothing is
// computed here: the amounts, the counts and the total come from `plan_transfer`.

type Amount = { raw: string; decimals: number };
type Vars = Record<string, string>;

/** A sentence of the catalog: its key and variables, and the count of a plural one. */
export interface Told {
  key: string;
  vars: Vars;
  count?: number;
}

/** One line under the amount: understood, a warning, or why the transfer cannot go. */
export interface StatusLine extends Told {
  tone: "ok" | "warn" | "bad";
}

/** «ETH», or «ETH · Arbitrum» when the asset is offered in several networks (as the wallet panel names it). */
export function tokenLabel(token: TransferToken): string {
  return token.showsNetwork ? `${token.asset} · ${token.network}` : token.asset;
}

/** A computed amount: two digits of a big one, four of one above 1, the token's precision (six at most) below. */
export function shownAmount(lang: Lang, amount: Amount, tokenDecimals: number): string {
  const whole = BigInt(amount.raw) / 10n ** BigInt(amount.decimals);
  const digits = whole >= 100n ? 2 : whole >= 1n ? 4 : Math.min(tokenDecimals, 6);
  return formatTokenAmount(lang, amount.raw, amount.decimals, { maxFractionDigits: digits });
}

/** A typed number: every digit the person typed. */
function typed(lang: Lang, amount: Amount | null): string {
  return amount ? formatTokenAmount(lang, amount.raw, amount.decimals) : "";
}

/** Under the amount: what the source holds when there is one source, otherwise how an amount is typed. */
export function hintOf(lang: Lang, token: TransferToken | undefined): Told {
  if (!token?.available) return { key: "tx.amount.hint", vars: {} };
  const amount = shownAmount(lang, token.available, token.decimals);
  return { key: "tx.avail", vars: { amount, token: token.asset } };
}

/** How the amount is understood, in one sentence. */
function described(
  lang: Lang,
  direction: TransferDirection,
  token: TransferToken,
  plan: TransferPlan,
): Told {
  const deposit = direction === "deposit";
  const from = typed(lang, plan.from);
  const to = typed(lang, plan.to);
  const name = token.asset;
  switch (plan.kind) {
    case "exact":
      return {
        key: deposit ? "tx.st.exact" : "tx.st.exact.wd",
        vars: { amount: from, token: name },
      };
    case "percent":
      return {
        key: deposit ? "tx.st.percent" : "tx.st.percent.wd",
        vars: { pct: from, token: name },
      };
    case "range":
      return { key: "tx.st.range", vars: { from, to, token: name } };
    case "rangePercent":
      return { key: "tx.st.rangePct", vars: { from, to, token: name } };
    default:
      return plan.reserve
        ? { key: "tx.st.allReserve", vars: { token: name, reserve: typed(lang, plan.reserve) } }
        : { key: "tx.st.all", vars: { token: name } };
  }
}

/** The lines under the amount, in the order of the reference: understood, the total, then what is left out. */
export function statusLines(
  lang: Lang,
  direction: TransferDirection,
  token: TransferToken,
  plan: TransferPlan,
): StatusLine[] {
  const name = token.asset;
  const total = shownAmount(lang, plan.total, token.decimals);
  const lines: StatusLine[] = [{ tone: "ok", ...described(lang, direction, token, plan) }];
  if (plan.ready > 0) {
    const about = plan.kind === "range" || plan.kind === "rangePercent";
    const key = about ? "tx.st.totalAbout" : "tx.st.total";
    lines.push({ tone: "ok", key, vars: { total, token: name } });
  }
  if (plan.over && plan.available) {
    const available = shownAmount(lang, plan.available, token.decimals);
    lines.push({ tone: "bad", key: "tx.st.over", vars: { total, available, token: name } });
  } else if (plan.ready === 0) {
    lines.push({ tone: "bad", key: "tx.st.none", vars: {} });
  }
  if (plan.short > 0 && plan.ready > 0) {
    lines.push({ tone: "warn", key: "tx.st.short", vars: { token: name }, count: plan.short });
  }
  if (plan.noAddress > 0 && direction === "deposit") {
    lines.push({ tone: "warn", key: "tx.st.noaddr", vars: {}, count: plan.noAddress });
  }
  return lines;
}

const AMOUNT_ERRORS: Record<string, string> = {
  AmountSyntax: "tx.err.syntax",
  AmountMixed: "tx.err.mixed",
  AmountOrder: "tx.err.order",
  AmountPercent: "tx.err.percent",
  AmountZero: "tx.err.zero",
  AmountDecimals: "tx.err.decimals",
};

/** The sentence for a text that is not an amount; none for an empty field and for any other refusal. */
export function amountErrorKey(error: unknown): string | null {
  return typeof error === "string" ? (AMOUNT_ERRORS[error] ?? null) : null;
}
