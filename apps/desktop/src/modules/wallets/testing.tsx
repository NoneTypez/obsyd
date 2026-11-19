import { render } from "@testing-library/react";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../../core/services";
import type { RefreshReport, WalletRow, WalletsService } from "../../core/wallets-service";
import { PageActionsSlot } from "../../ui/PageHead";
import { WalletsPage } from "./WalletsPage";

/** A wallets service that answers with `rows` (later answers may change) and records its calls. */
export function fakeWallets(...answers: WalletRow[][]): WalletsService & {
  list: ReturnType<typeof vi.fn>;
  refresh: ReturnType<typeof vi.fn>;
} {
  let call = 0;
  const report: RefreshReport = { written: 1, failed: [] };
  return {
    list: vi.fn(() => {
      const rows = answers[Math.min(call, answers.length - 1)] ?? [];
      call += 1;
      return Promise.resolve(rows);
    }),
    refresh: vi.fn(() => Promise.resolve(report)),
  };
}

/** For the tests of the wallets module: the page with the slot of the shell head, a language and services. */
export function openWallets(services: Partial<CoreServices>, lang: Lang = "en") {
  return render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <PageActionsSlot>
          {(slot) => (
            <>
              {slot}
              <WalletsPage />
            </>
          )}
        </PageActionsSlot>
      </I18nProvider>
    </ServicesProvider>,
  );
}
