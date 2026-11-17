import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { CoreServices } from "../../core/services";
import { ServicesProvider } from "../../core/services";
import { accessRoute } from "./routes";

/** For the tests of the access module: its routes under a router, and a plain stand-in for the shell. */
export function openAccess(
  path: string,
  options: { services?: Partial<CoreServices>; lang?: Lang } = {},
) {
  const router = createMemoryRouter([accessRoute(), { path: "*", element: <h1>Shell</h1> }], {
    initialEntries: [path],
  });
  render(
    <ServicesProvider services={options.services ?? {}}>
      <I18nProvider initial={options.lang ?? "en"}>
        <RouterProvider router={router} />
      </I18nProvider>
    </ServicesProvider>,
  );
  return router;
}
