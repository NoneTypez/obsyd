import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useLocation, useParams } from "react-router";
import { I18nProvider } from "../../../core/i18n/I18nProvider";
import type { Lang } from "../../../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../../../core/services";
import { PageActionsSlot, useOwnTitle } from "../../../ui/PageHead";
import { ToastProvider } from "../../../ui/Toasts";
import { RunPage } from "./RunPage";

/** Where a button of the card led in these tests. */
function Landed(props: { name: string }) {
  const location = useLocation();
  const params = useParams();
  return (
    <p>
      the {props.name} {params.run ?? ""} {JSON.stringify(location.state)}
    </p>
  );
}

/** The title the page gives the shell head. */
function OwnTitle() {
  return <h1>{useOwnTitle() ?? ""}</h1>;
}

/** The card of `runId` with the slot of the shell head, its own title, toasts, a language and services. */
export function openRunCard(services: Partial<CoreServices>, runId = "r1", lang: Lang = "en") {
  const router = createMemoryRouter(
    [
      { path: "/runs", element: <Landed name="list" /> },
      { path: "/runs/new", element: <Landed name="wizard" /> },
      { path: "/runs/:run", element: <RunPage /> },
      { path: "/log", element: <Landed name="log" /> },
    ],
    { initialEntries: [`/runs/${runId}`] },
  );
  const view = render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <ToastProvider>
          <PageActionsSlot>
            {(slot) => (
              <>
                <OwnTitle />
                {slot}
                <RouterProvider router={router} />
              </>
            )}
          </PageActionsSlot>
        </ToastProvider>
      </I18nProvider>
    </ServicesProvider>,
  );
  return { ...view, router };
}
