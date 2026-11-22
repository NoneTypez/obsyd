import { render } from "@testing-library/react";
import { vi } from "vitest";
import type {
  ConnectedExchange,
  ExchangeRow,
  ExchangesService,
} from "../../core/exchanges-service";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { DEMO_WALLET_COUNT, demoExchanges } from "../../core/stub/exchanges-demo";
import { PageActionsSlot } from "../../ui/PageHead";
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
): FakeExchanges {
  return {
    list: vi.fn(() => Promise.resolve({ rows, walletCount: DEMO_WALLET_COUNT })),
    connect: vi.fn(connect),
    forget: vi.fn(() => Promise.resolve()),
    disconnect: vi.fn(() => Promise.resolve()),
  };
}

/** The exchanges page with the slot of the shell head, a language and services. */
export function openExchanges(services: Partial<CoreServices>, lang: Lang = "en") {
  return render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <PageActionsSlot>
          {(slot) => (
            <>
              {slot}
              <ExchangesPage />
            </>
          )}
        </PageActionsSlot>
      </I18nProvider>
    </ServicesProvider>,
  );
}
