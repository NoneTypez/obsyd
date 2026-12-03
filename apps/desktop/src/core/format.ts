// The one place that formats numbers, money, token amounts, dates and durations (Intl, language-aware).
// Money and token amounts are integers (bigint or a digit string), never float.
import { type Lang, localeOf } from "./i18n/lang";

type Numeric = number | bigint;
type TimeOptions = { timeZone?: string };

// Intl.NumberFormat reads a decimal string exactly, so no value passes through Number.
const exact = (text: string) => text as `${number}`;

export function formatNumber(
  lang: Lang,
  value: Numeric,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(localeOf(lang), options).format(value);
}

/** Exact decimal text (`182.4`) without decimals when whole, else with two (a price of a futures position). */
export function formatDecimalText(lang: Lang, text: string): string {
  const whole = !/\.\d*[1-9]/.test(text);
  return new Intl.NumberFormat(localeOf(lang), {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(exact(text));
}

/** A fraction as a rounded percent: 0.125 is 13%. */
export function formatPercent(lang: Lang, fraction: number): string {
  return new Intl.NumberFormat(localeOf(lang), {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(fraction);
}

/** A change as a share with its sign and up to one fraction digit (+7.3%); zero has no sign. */
export function formatSignedPercent(lang: Lang, fraction: number): string {
  return new Intl.NumberFormat(localeOf(lang), {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(fraction);
}

/** Splits a whole raw amount into sign, integer part and fraction digits at `decimals`. */
function decimalString(raw: bigint, decimals: number): string {
  const sign = raw < 0n ? "-" : "";
  const digits = (raw < 0n ? -raw : raw).toString().padStart(decimals + 1, "0");
  if (decimals === 0) return sign + digits;
  return `${sign}${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
}

/** Integer cents as dollars, without fractions unless asked. */
export function formatUsd(lang: Lang, cents: bigint, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(localeOf(lang), {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
    ...options,
  }).format(exact(decimalString(cents, 2)));
}

/** An exact core value (`raw` digits, `decimals` of them after the point) in whole cents, half a cent up. */
function centsOf(raw: string, decimals: number): bigint {
  if (!/^\d+$/.test(raw)) throw new Error("a USD value is digits");
  const value = BigInt(raw);
  if (decimals <= 2) return value * 10n ** BigInt(2 - decimals);
  const unit = 10n ** BigInt(decimals - 2);
  return (value + unit / 2n) / unit;
}

/** An exact USD value of the core (digits and a scale, ADR 0039) as dollars; rounded to cents only here. */
export function formatUsdRaw(
  lang: Lang,
  raw: string,
  decimals: number,
  options?: Intl.NumberFormatOptions,
): string {
  return formatUsd(lang, centsOf(raw, decimals), options);
}

const MAX_FRACTION_DIGITS = 100; // the limit of Intl.NumberFormat

/** A raw token amount (a whole number of the smallest units) shown in whole tokens, without losing digits. */
export function formatTokenAmount(
  lang: Lang,
  raw: bigint | string,
  decimals: number,
  options?: { maxFractionDigits?: number },
): string {
  if (typeof raw === "string" && !/^-?\d+$/.test(raw)) {
    throw new Error(`a raw token amount must be a whole number, got "${raw}"`);
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_FRACTION_DIGITS) {
    throw new Error(
      `token decimals must be an integer from 0 to ${MAX_FRACTION_DIGITS}, got ${decimals}`,
    );
  }
  return new Intl.NumberFormat(localeOf(lang), {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.min(options?.maxFractionDigits ?? decimals, MAX_FRACTION_DIGITS),
  }).format(exact(decimalString(BigInt(raw), decimals)));
}

// A small amount or price keeps two significant digits instead of becoming a zero (`morePrecision` picks the
// more precise of the two roundings).
const SMALL: Intl.NumberFormatOptions = {
  maximumSignificantDigits: 2,
  roundingPriority: "morePrecision",
};

/**
 * A raw token amount shortened for a table (the reference panel): a whole amount without fractions, a fractional
 * one with two to four digits, a small one with two significant digits. The exact amount is `formatTokenAmount`.
 */
export function formatTokenShort(lang: Lang, raw: string, decimals: number): string {
  const whole = BigInt(raw) % 10n ** BigInt(decimals) === 0n;
  return new Intl.NumberFormat(localeOf(lang), {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 4,
    ...(whole ? {} : SMALL),
  }).format(exact(decimalString(BigInt(raw), decimals)));
}

/** An exact USD price of the core in cents, never rounded to cents first; a price below a cent keeps two digits. */
export function formatPriceRaw(lang: Lang, raw: string, decimals: number): string {
  return new Intl.NumberFormat(localeOf(lang), {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...SMALL,
  }).format(exact(decimalString(BigInt(raw), decimals)));
}

function zone(options?: TimeOptions): Pick<Intl.DateTimeFormatOptions, "timeZone"> {
  return options?.timeZone === undefined ? {} : { timeZone: options.timeZone };
}

export function formatDate(lang: Lang, value: Date | string, options?: TimeOptions): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...zone(options),
  }).format(new Date(value));
}

/** The day and the short month, without the year (the labels under a chart). */
export function formatDay(lang: Lang, value: Date | string, options?: TimeOptions): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    day: "numeric",
    month: "short",
    ...zone(options),
  }).format(new Date(value));
}

/** The day, the short month and a 24-hour time, in the system time zone unless one is given. */
export function formatDateTime(lang: Lang, value: Date | string, options?: TimeOptions): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...zone(options),
  }).format(new Date(value));
}

/** A 24-hour time of day, in the system time zone unless one is given. */
export function formatTime(lang: Lang, value: Date | string, options?: TimeOptions): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...zone(options),
  }).format(new Date(value));
}

/** Minutes as "1h 24m" or "45m", worded by the string catalog. */
export function formatDuration(
  t: (key: string, vars?: Record<string, string | number>) => string,
  minutes: number,
): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0
    ? t("common.duration.hm", { h: hours, m: rest })
    : t("common.duration.m", { m: rest });
}

/** The local calendar date as `YYYY-MM-DD` (the date the core puts in export file names). */
export function localDate(value: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

// "0x7a3e…f21c" is 11 characters; anything that short is shown whole.
const SHORT_ENOUGH = 13;

/** An address as lists show it: the first six and the last four characters; the copy button gives it whole. */
export function shortAddress(address: string): string {
  if (address.length <= SHORT_ENOUGH) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
