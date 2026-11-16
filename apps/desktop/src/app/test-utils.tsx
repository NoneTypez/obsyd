import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { I18nProvider } from "../core/i18n/I18nProvider";
import type { Lang } from "../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../core/services";

interface Options {
  lang?: Lang;
  services?: Partial<CoreServices>;
  path?: string;
}

/** Renders a piece of the shell with the language, the core services and a router around it. */
export function renderInShell(ui: ReactElement, options: Options = {}) {
  return render(
    <ServicesProvider services={options.services ?? {}}>
      <I18nProvider initial={options.lang ?? "en"}>
        <MemoryRouter initialEntries={[options.path ?? "/dashboard"]}>{ui}</MemoryRouter>
      </I18nProvider>
    </ServicesProvider>,
  );
}
