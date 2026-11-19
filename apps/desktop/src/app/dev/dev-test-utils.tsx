import { render } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../core/services";
import type { ScreenSelection } from "../../core/stub/dev-params";
import { createStubNet } from "../../core/stub/stub-net";
import { createAppRouter } from "../router";

/** The selection of a reference screen of the stub core. */
export const dev = (screen: string): ScreenSelection => ({
  screen,
  state: "normal",
  overlay: undefined,
  lang: "en",
  extra: {},
});

/** The application at `path`, with the stub selection and its data sources when given. */
export function open(path: string, selection?: ScreenSelection) {
  return render(
    <ServicesProvider services={selection ? { dev: selection, net: createStubNet(selection) } : {}}>
      <I18nProvider>
        <RouterProvider router={createAppRouter("memory", path, selection)} />
      </I18nProvider>
    </ServicesProvider>,
  );
}
