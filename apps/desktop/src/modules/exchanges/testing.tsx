import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import type {
  AdapterExchange,
  ConnectedExchange,
  ExchangeRow,
  ExchangesService,
} from "../../core/exchanges-service";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { demoAccounts } from "../../core/stub/exchange-accounts-demo";
import { demoBalances } from "../../core/stub/exchange-balances-demo";
import { DEMO_WALLET_COUNT, demoExchanges } from "../../core/stub/exchanges-demo";
import type { TransferScope, TransfersService } from "../../core/transfers-service";
import { PageActionsSlot } from "../../ui/PageHead";
import { ExchangePage } from "./card/ExchangePage";
import { ExchangesPage } from "./ExchangesPage";

export const GOOD: ConnectedExchange = {
  id: "a1",
  rights: { read: true, spot: true, withdraw: false },
};

type Fn = ReturnType<typeof vi.fn>;
export type FakeExchanges = ExchangesService & { [K in keyof ExchangesService]: Fn };

/** An exchanges service with the reference rows (or the given ones) that records its calls. */
export function fakeExchanges(
  rows: ExchangeRow[] = demoExchanges(),
  connect: () => Promise<ConnectedExchange> = () => Promise.resolve(GOOD),
  adapters: AdapterExchange[] = [],
): FakeExchanges {
  return {
    list: vi.fn(() => Promise.resolve({ rows, walletCount: DEMO_WALLET_COUNT, adapters })),
    connect: vi.fn(connect),
    forget: vi.fn(() => Promise.resolve()),
    disconnect: vi.fn(() => Promise.resolve()),
    card: vi.fn(() => Promise.resolve(demoAccounts("normal"))),
    addSub: vi.fn(() => Promise.resolve({ ...GOOD, id: "a9" })),
    replaceKeys: vi.fn(() => Promise.resolve(GOOD.rights)),
    balances: vi.fn(() => Promise.resolve({ rows: demoBalances("normal"), updatedAt: null })),
    refresh: vi.fn(() => Promise.resolve({ written: 1, failed: [] })),
  };
}

/** A transfers service that offers one exchange and one token for any scope, and records what it was asked. */
export function fakeTransfers() {
  const options = vi.fn(async (scope: TransferScope) => ({
    wallets: scope.walletIds?.length ?? 7,
    walletLabel: null,
    exchanges: [{ id: scope.exchange, name: "Binance" }],
    accounts: [{ id: "a0", label: "Main account", main: true }],
    accountId: scope.direction === "withdraw" ? "a0" : null,
    withdrawRight: scope.direction === "withdraw" ? true : null,
    supported: true,
    tokens: [],
  }));
  const plan = vi.fn(() => Promise.reject("UnknownToken"));
  const targets = vi.fn(() => Promise.resolve({ deposit: [], withdraw: [] }));
  return { options, plan, targets } satisfies TransfersService;
}

/** The exchanges page with the slot of the shell head, a language and services; a card is one step away. */
export function openExchanges(services: Partial<CoreServices>, lang: Lang = "en") {
  const router = createMemoryRouter(
    [
      { path: "/exchanges", element: <ExchangesPage /> },
      { path: "/exchanges/:exchange/:tab?", element: <p>exchange card</p> },
      { path: "/plugins", element: <p>plugins</p> },
    ],
    { initialEntries: ["/exchanges"] },
  );
  const view = render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <PageActionsSlot>
          {(slot) => (
            <>
              {slot}
              <RouterProvider router={router} />
            </>
          )}
        </PageActionsSlot>
      </I18nProvider>
    </ServicesProvider>,
  );
  return { ...view, router };
}

/** The card of an exchange at `path` (`/exchanges/<id>`) with the shell head slot, the list one step back. */
export function openCard(
  services: Partial<CoreServices>,
  path = "/exchanges/binance",
  lang: Lang = "en",
) {
  const router = createMemoryRouter(
    [
      { path: "/exchanges", element: <p>exchanges list</p> },
      { path: "/exchanges/:exchange/:tab?", element: <ExchangePage /> },
    ],
    { initialEntries: [path] },
  );
  const view = render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <PageActionsSlot>
          {(slot) => (
            <>
              {slot}
              <RouterProvider router={router} />
            </>
          )}
        </PageActionsSlot>
      </I18nProvider>
    </ServicesProvider>,
  );
  return { ...view, router };
}
