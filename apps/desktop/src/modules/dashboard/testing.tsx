import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { createStubCore } from "../../core/stub/stub-core";
import { PageActionsSlot } from "../../ui/PageHead";
import { DashboardPage } from "./DashboardPage";

/** The services of a reference state of the dashboard (the stub core), with some replaced. */
export function dashboardServices(
  state = "normal",
  overrides: Partial<CoreServices> = {},
): Partial<CoreServices> {
  const core = createStubCore(`?screen=dashboard&state=${state}`);
  const { dev: _dev, ...rest } = core;
  return { ...rest, ...overrides };
}

/** For the tests of the dashboard module: the page with the slot of the shell head, a language and services. */
export function openDashboard(services: Partial<CoreServices>, lang: Lang = "en") {
  return render(
    <MemoryRouter>
      <ServicesProvider services={services}>
        <I18nProvider initial={lang}>
          <PageActionsSlot>
            {(slot) => (
              <>
                {slot}
                <DashboardPage />
              </>
            )}
          </PageActionsSlot>
        </I18nProvider>
      </ServicesProvider>
    </MemoryRouter>,
  );
}
