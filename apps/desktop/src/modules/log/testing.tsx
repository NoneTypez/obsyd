import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { LogService } from "../../core/log-service";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { parseDevParams } from "../../core/stub/dev-params";
import { createStubLog, logPreset } from "../../core/stub/stub-log";
import { PageActionsSlot } from "../../ui/PageHead";
import { LogPage } from "./LogPage";

/** The stand-in journal of a reference state (`?screen=log&state=…&tab=…`) and the preset it opens with. */
export function stubLog(search: string): Partial<CoreServices> {
  const dev = parseDevParams(`?screen=log&${search}`);
  return { log: createStubLog(dev), dev: { ...dev, log: logPreset(dev) } };
}

/** The journal with the slot of the shell head, a language and services. */
export function openLog(services: Partial<CoreServices>, lang: Lang = "en", state?: unknown) {
  const router = createMemoryRouter(
    [
      { path: "/log", element: <LogPage /> },
      { path: "/elsewhere", element: <p>elsewhere</p> },
      { path: "/runs/:run", element: <p>run card</p> },
    ],
    { initialEntries: [{ pathname: "/log", state }] },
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

export type { LogService };
