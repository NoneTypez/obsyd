import { type ExchangeInfo, exchangeInfo } from "../exchanges-view";

/** The tabs of an exchange card (EX-03); «Accounts» works since E03, the others come with E04, E05 and E07. */
export const CARD_TABS = ["accounts", "balances", "addresses", "spot"] as const;
export type CardTab = (typeof CARD_TABS)[number];

/** The tabs of an exchange: an own exchange (E09b) has its accounts and balances only. */
export function cardTabs(info: ExchangeInfo): readonly CardTab[] {
  return info.own ? ["accounts", "balances"] : CARD_TABS;
}

/** The path of an exchange card. */
export function cardPath(exchange: string, tab: CardTab = "accounts"): string {
  return tab === "accounts" ? `/exchanges/${exchange}` : `/exchanges/${exchange}/${tab}`;
}

/** The page title of a card: the exchange's own name, the same in every language; an own exchange names itself
 * from its page (E09b). */
export function cardTitle(params: Record<string, string | undefined>): string | undefined {
  return exchangeInfo(params.exchange ?? "")?.name;
}
