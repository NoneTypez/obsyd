import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { ServicesProvider } from "../../core/services";
import type { SettingsService } from "../../core/settings-service";
import { SettingsPage } from "./SettingsPage";

/** A settings service of the tests: the version of the reference, a language write that can be watched. */
export function fakeSettings(overrides: Partial<SettingsService> = {}): SettingsService {
  return {
    language: vi.fn(async () => "en" as const),
    setLanguage: vi.fn(async () => null),
    about: vi.fn(async () => ({ version: "0.1.0" })),
    ...overrides,
  };
}

/** Opens the settings page on its route (`/settings/:tab?`) with the given service. */
export function openSettings(path: string, settings: SettingsService, lang: Lang = "en") {
  const router = createMemoryRouter([{ path: "/settings/:tab?", element: <SettingsPage /> }], {
    initialEntries: [path],
  });
  render(
    <ServicesProvider services={{ settings }}>
      <I18nProvider initial={lang}>
        <RouterProvider router={router} />
      </I18nProvider>
    </ServicesProvider>,
  );
  return router;
}
