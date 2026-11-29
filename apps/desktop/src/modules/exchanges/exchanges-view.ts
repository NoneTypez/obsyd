import type {
  AdapterExchange,
  ExchangeList,
  ExchangeRow,
  ExchangeStatus,
} from "../../core/exchanges-service";
import type { LogoName } from "../../ui/brand/Logo";

/**
 * An exchange of the screen: one of the eight of v1 (its ccxt id, also its logo) or an own exchange through its
 * adapter (E09b: `adapter:<key>`, a monogram of its name); its own name and whether its key has a passphrase.
 */
export interface ExchangeInfo {
  id: string;
  name: string;
  /** The logo of a built-in exchange; an own exchange has none. */
  logo?: LogoName;
  passphrase: boolean;
  /** `false`: the core has no withdrawals on this exchange (HTX does not sign the body of one, ADR 0065). */
  withdrawals?: false;
  /** An own exchange (E09b, ADR 0092): accounts and balances only, no deposit addresses, spot or transfers. */
  own?: true;
}

const builtin = (id: LogoName, name: string, passphrase: boolean): ExchangeInfo => ({
  id,
  name,
  logo: id,
  passphrase,
});

/** The exchanges in the order of the reference (EX-01). Names are proper names, the same in every language. */
export const EXCHANGES: readonly ExchangeInfo[] = [
  builtin("binance", "Binance", false),
  builtin("bybit", "Bybit", false),
  builtin("kucoin", "KuCoin", true),
  builtin("gate", "Gate", false),
  builtin("mexc", "MEXC", false),
  builtin("okx", "OKX", true),
  builtin("bingx", "BingX", false),
  { ...builtin("htx", "HTX", false), withdrawals: false },
];

export function exchangeInfo(id: string): ExchangeInfo | undefined {
  return EXCHANGES.find((exchange) => exchange.id === id);
}

const OWN_PREFIX = "adapter:";

/** An own exchange: its adapter's name, or the adapter's key once the adapter is gone. */
function ownInfo(exchange: string, adapters: readonly AdapterExchange[]): ExchangeInfo {
  const adapter = adapters.find((candidate) => candidate.exchange === exchange);
  const name = adapter?.name ?? exchange.slice(OWN_PREFIX.length);
  return { id: exchange, name, passphrase: false, withdrawals: false, own: true };
}

/** A row of the screen: the exchange, the core's row when it has an account, and its status. */
export interface ExchangeView {
  info: ExchangeInfo;
  row: ExchangeRow | null;
  status: ExchangeStatus | "off";
}

function viewOf(info: ExchangeInfo, rows: readonly ExchangeRow[]): ExchangeView {
  const row = rows.find((candidate) => candidate.exchange === info.id) ?? null;
  return { info, row, status: row ? row.status : "off" };
}

/** All eight in their order; the core lists only the connected ones. */
export function exchangeViews(rows: readonly ExchangeRow[]): ExchangeView[] {
  return EXCHANGES.map((info) => viewOf(info, rows));
}

/** The own exchanges of the list: every enabled adapter, then the accounts of switched-off or removed ones. */
function ownViews(list: ExchangeList): ExchangeView[] {
  const enabled = list.adapters.filter((a) => a.enabled).map((a) => a.exchange);
  const held = list.rows.map((row) => row.exchange).filter((id) => id.startsWith(OWN_PREFIX));
  const ids = [...enabled, ...held.filter((id) => !enabled.includes(id))];
  return ids.map((id) => viewOf(ownInfo(id, list.adapters), list.rows));
}

/** The rows of the screen (E09b): the eight, then the own exchanges. */
export function listViews(list: ExchangeList): ExchangeView[] {
  return [...exchangeViews(list.rows), ...ownViews(list)];
}

/** The exchange of the screen with that id: a built-in one, or an own one the list knows. */
export function infoOf(list: ExchangeList | null, id: string): ExchangeInfo | undefined {
  const own = list ? ownViews(list).find((view) => view.info.id === id) : undefined;
  return exchangeInfo(id) ?? own?.info;
}

/** What «Connect exchange» offers: the eight, then every enabled adapter. */
export function connectable(list: ExchangeList | null): ExchangeInfo[] {
  const own = (list?.adapters ?? []).filter((a) => a.enabled);
  return [...EXCHANGES, ...own.map((a) => ownInfo(a.exchange, list?.adapters ?? []))];
}
