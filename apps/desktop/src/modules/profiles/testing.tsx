import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { ProfileGroups, ProfileRow, ProfilesService } from "../../core/profiles-service";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { parseDevParams } from "../../core/stub/dev-params";
import { demoProfilePage } from "../../core/stub/profile-page-demo";
import { DEMO_GROUPS, demoProfiles } from "../../core/stub/profiles-demo";
import { createStubProfiles } from "../../core/stub/stub-profiles";
import { PageActionsSlot } from "../../ui/PageHead";
import { ProfilesPage } from "./ProfilesPage";

/** The group panel of an empty vault. */
export const NO_GROUPS: ProfileGroups = { ...DEMO_GROUPS, ungrouped: 0, total: 0 };

/** A profiles service that answers with the reference profiles and panel (or the given ones) and records its calls. */
export function fakeProfiles(
  rows: ProfileRow[] = demoProfiles("normal"),
  counts: ProfileGroups = DEMO_GROUPS,
): ProfilesService & {
  list: ReturnType<typeof vi.fn>;
  groups: ReturnType<typeof vi.fn>;
  page: ReturnType<typeof vi.fn>;
  saveNotes: ReturnType<typeof vi.fn>;
} {
  return {
    list: vi.fn(() => Promise.resolve(rows)),
    groups: vi.fn(() => Promise.resolve(counts)),
    createGroup: vi.fn(() => Promise.resolve("g1")),
    renameGroup: vi.fn(() => Promise.resolve(null)),
    deleteGroup: vi.fn(() => Promise.resolve(null)),
    create: vi.fn(() => Promise.resolve("p1")),
    move: vi.fn(() => Promise.resolve(null)),
    deletion: vi.fn(() =>
      Promise.resolve({ profiles: 0, wallets: 0, accounts: 0, passwords: 0, tokens: 0 }),
    ),
    remove: vi.fn(() => Promise.resolve(null)),
    page: vi.fn(() => Promise.resolve(demoProfilePage("normal"))),
    saveNotes: vi.fn(() => Promise.resolve(null)),
    update: vi.fn(() => Promise.resolve(null)),
    addAccount: vi.fn(() => Promise.resolve("acc-new")),
    updateAccount: vi.fn(() => Promise.resolve(null)),
    removeAccount: vi.fn(() => Promise.resolve(null)),
    revealSecret: vi.fn(() => Promise.reject("WrongPassword")),
    onRevealExpired: vi.fn(() => () => undefined),
  };
}

/** The stand-in profiles of a reference state, stateful, with every call spied on (P02). */
export function stubProfiles(state = "normal", screen = "profiles") {
  const service = createStubProfiles(parseDevParams(`?screen=${screen}&state=${state}`));
  for (const key of Object.keys(service) as (keyof ProfilesService)[]) vi.spyOn(service, key);
  return service;
}

/** The stub selection of a reference state of the profiles screen. */
export function devState(state: string, profiles: CoreServices["dev"]["profiles"]) {
  return {
    screen: "profiles",
    state,
    overlay: undefined,
    lang: "en" as const,
    extra: {},
    profiles,
  };
}

/** For the tests of the profiles module: the page with the slot of the shell head, a language and services; the
 * page of a profile is one step away. */
export function openProfiles(services: Partial<CoreServices>, lang: Lang = "en") {
  const router = createMemoryRouter(
    [
      { path: "/profiles", element: <ProfilesPage /> },
      { path: "/profiles/:profile/:tab?", element: <p>profile page</p> },
    ],
    { initialEntries: ["/profiles"] },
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
