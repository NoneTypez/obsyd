import { render } from "@testing-library/react";
import { createMemoryRouter, type InitialEntry, RouterProvider } from "react-router";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { PluginRow, PluginsService } from "../../core/plugins-service";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { demoPluginPage } from "../../core/stub/plugin-page-demo";
import { DEMO_ADAPTERS, DEMO_INSTALL, demoPlugins } from "../../core/stub/plugins-demo";
import type { PluginsPreset } from "../../core/stub/stub-plugins";
import { PageActionsSlot, useOwnTitle } from "../../ui/PageHead";
import { ToastProvider } from "../../ui/Toasts";
import { PluginsPage } from "./PluginsPage";
import { PluginPage } from "./page/PluginPage";

type Spied = { [K in keyof PluginsService]: ReturnType<typeof vi.fn> & PluginsService[K] };

/** A plugins service with the reference plugins and adapter (or the given rows) that records its calls. */
export function fakePlugins(
  rows: PluginRow[] = [...demoPlugins("normal"), ...DEMO_ADAPTERS],
): Spied {
  const pkg = DEMO_INSTALL.plugin;
  return {
    list: vi.fn(() => Promise.resolve(rows)),
    page: vi.fn((id: string) => Promise.resolve(demoPluginPage(id))),
    pickFolder: vi.fn(() => Promise.resolve(pkg.folder)),
    check: vi.fn(() => Promise.resolve({ Passed: { ...pkg.package, expected: false } })),
    install: vi.fn(() => Promise.resolve({ id: "recap", name: "recap", enabled: false })),
    forget: vi.fn(() => Promise.resolve()),
    setEnabled: vi.fn(() => Promise.resolve(null)),
    remove: vi.fn(() => Promise.resolve(null)),
  } as Spied;
}

/** The stub selection of a reference state of the plugins screen. */
export function devState(state: string, plugins: PluginsPreset): CoreServices["dev"] {
  return { screen: "plugins", state, overlay: undefined, lang: "en", extra: {}, plugins };
}

/** The title the card gave itself, where the shell head would show it. */
function OwnTitle() {
  return <h1>{useOwnTitle()}</h1>;
}

/** The plugins list and the card of one plugin (PL05) with the slot of the shell head, toasts, a language and services. */
export function openPlugins(
  services: Partial<CoreServices>,
  lang: Lang = "en",
  path: InitialEntry = "/plugins",
) {
  const router = createMemoryRouter(
    [
      { path: "/plugins", element: <PluginsPage /> },
      { path: "/plugins/:plugin", element: <PluginPage /> },
      { path: "/projects/:project", element: <p>project card</p> },
      { path: "/runs", element: <p>runs list</p> },
      { path: "/runs/:run", element: <p>run card</p> },
    ],
    { initialEntries: [path] },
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

/** The card of one plugin, `claim` by default. */
export function openPlugin(services: Partial<CoreServices>, id = "claim", lang: Lang = "en") {
  return openPlugins(services, lang, `/plugins/${id}`);
}
