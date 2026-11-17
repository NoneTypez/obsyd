import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nProvider } from "../core/i18n/I18nProvider";
import type { Lang } from "../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../core/services";

/** For the tests of `ui`: renders a component with a language and core services (no shell, no router). */
export function renderUi(
  ui: ReactElement,
  options: { lang?: Lang; services?: Partial<CoreServices> } = {},
) {
  return render(
    <ServicesProvider services={options.services ?? {}}>
      <I18nProvider initial={options.lang ?? "en"}>{ui}</I18nProvider>
    </ServicesProvider>,
  );
}
