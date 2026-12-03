import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../../core/services";
import type { SettingsService } from "../../core/settings-service";
import { createStubSettings } from "../../core/stub/stub-settings";
import { ToastProvider } from "../../ui/Toasts";
import { SettingsPage } from "./SettingsPage";

/** A settings service of the tests: the version of the reference, a language write that can be watched. */
export function fakeSettings(overrides: Partial<SettingsService> = {}): SettingsService {
  const stub = createStubSettings("en");
  return {
    ...stub,
    language: vi.fn(async () => "en" as const),
    setLanguage: vi.fn(async () => null),
    about: vi.fn(async () => ({ version: "0.1.0" })),
    sources: vi.fn(stub.sources),
    details: vi.fn(stub.details),
    checkSource: vi.fn(stub.checkSource),
    saveChecked: vi.fn(stub.saveChecked),
    forgetChecked: vi.fn(stub.forgetChecked),
    checkOne: vi.fn(stub.checkOne),
    revealKey: vi.fn(stub.revealKey),
    ...overrides,
  };
}

/** Opens the settings page on its route (`/settings/:tab?`) with the given service. */
export function openSettings(
  path: string,
  settings: SettingsService,
  lang: Lang = "en",
  more: Partial<CoreServices> = {},
) {
  const router = createMemoryRouter([{ path: "/settings/:tab?", element: <SettingsPage /> }], {
    initialEntries: [path],
  });
  render(
    <ServicesProvider services={{ settings, ...more }}>
      <I18nProvider initial={lang}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </I18nProvider>
    </ServicesProvider>,
  );
  return router;
}
