import { exchangeInfo } from "../exchanges-view";

/** The tabs of an exchange card (EX-03); «Accounts» works since E03, the others come with E04, E05 and E07. */
export const CARD_TABS = ["accounts", "balances", "addresses", "spot"] as const;
export type CardTab = (typeof CARD_TABS)[number];

/** The path of an exchange card. */
export function cardPath(exchange: string, tab: CardTab = "accounts"): string {
  return tab === "accounts" ? `/exchanges/${exchange}` : `/exchanges/${exchange}/${tab}`;
}

/** The page title of a card: the exchange's own name, the same in every language. */
export function cardTitle(params: Record<string, string | undefined>): string | undefined {
  return exchangeInfo(params.exchange ?? "")?.name;
}
