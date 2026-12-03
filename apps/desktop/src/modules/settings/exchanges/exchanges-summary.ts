import type { ExchangeList } from "../../../core/exchanges-service";
import { EXCHANGE_ORDER, exchangeLogo, exchangeRank } from "../../../ui/brand/exchanges";
import type { LogoName } from "../../../ui/brand/Logo";

/** A connected exchange of the stack: the logo of a built-in one, the name of an own one (E09b). */
export interface ExchangeMark {
  id: string;
  logo: LogoName | undefined;
  name: string;
}

export interface ExchangesSummary {
  connected: ExchangeMark[];
  /** The exchanges that can be connected: the eight and every own exchange the exchanges screen lists. */
  total: number;
}

/** What «Exchange connections» shows (ST-04): the connected exchanges in the screen's order, and how many can be. */
export function exchangesSummary(list: ExchangeList): ExchangesSummary {
  const names = new Map(list.adapters.map((a) => [a.exchange, a.name]));
  const connected = list.rows
    .filter((row) => row.accounts > 0)
    .sort((a, b) => exchangeRank(a.exchange) - exchangeRank(b.exchange))
    .map((row) => ({
      id: row.exchange,
      logo: exchangeLogo(row.exchange),
      name: names.get(row.exchange) ?? row.exchange.replace(/^adapter:/, ""),
    }));
  const shown = new Set(connected.map((mark) => mark.id));
  // As the exchanges screen: an enabled adapter always, another (off or removed) while it has accounts.
  const own = new Set(list.adapters.filter((a) => a.enabled).map((a) => a.exchange));
  for (const id of shown) if (exchangeLogo(id) === undefined) own.add(id);
  return { connected, total: EXCHANGE_ORDER.length + own.size };
}
