import { render } from "@testing-library/react";
import { createMemoryRouter, type InitialEntry, RouterProvider } from "react-router";
import { I18nProvider } from "../../../core/i18n/I18nProvider";
import type { Lang } from "../../../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../../../core/services";
import { PageActionsSlot, useOwnTitle } from "../../../ui/PageHead";
import { ProfilePage } from "./ProfilePage";

/** The title the page gave itself, where the shell head would show it. */
function OwnTitle() {
  return <h1>{useOwnTitle()}</h1>;
}

/** The page of a profile with the slot of the shell head, a language and services; the list is one step away. */
export function openProfile(
  services: Partial<CoreServices>,
  path: InitialEntry = "/profiles/farm014",
  lang: Lang = "en",
) {
  const router = createMemoryRouter(
    [
      { path: "/profiles", element: <p>profiles list</p> },
      { path: "/profiles/:profile/:tab?", element: <ProfilePage /> },
    ],
    { initialEntries: [path] },
  );
  const view = render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <PageActionsSlot>
          {(slot) => (
            <>
              <OwnTitle />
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
