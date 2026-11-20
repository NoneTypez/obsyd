import { render } from "@testing-library/react";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { ProfileGroups, ProfileRow, ProfilesService } from "../../core/profiles-service";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { DEMO_GROUPS, demoProfiles } from "../../core/stub/profiles-demo";
import { PageActionsSlot } from "../../ui/PageHead";
import { ProfilesPage } from "./ProfilesPage";

/** The group panel of an empty vault. */
export const NO_GROUPS: ProfileGroups = { ...DEMO_GROUPS, ungrouped: 0, total: 0 };

/** A profiles service that answers with the reference profiles and panel (or the given ones) and records its calls. */
export function fakeProfiles(
  rows: ProfileRow[] = demoProfiles("normal"),
  counts: ProfileGroups = DEMO_GROUPS,
): ProfilesService & { list: ReturnType<typeof vi.fn>; groups: ReturnType<typeof vi.fn> } {
  return {
    list: vi.fn(() => Promise.resolve(rows)),
    groups: vi.fn(() => Promise.resolve(counts)),
    createGroup: vi.fn(() => Promise.resolve("g1")),
    renameGroup: vi.fn(() => Promise.resolve(null)),
    deleteGroup: vi.fn(() => Promise.resolve(null)),
  };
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

/** For the tests of the profiles module: the page with the slot of the shell head, a language and services. */
export function openProfiles(services: Partial<CoreServices>, lang: Lang = "en") {
  return render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <PageActionsSlot>
          {(slot) => (
            <>
              {slot}
              <ProfilesPage />
            </>
          )}
        </PageActionsSlot>
      </I18nProvider>
    </ServicesProvider>,
  );
}
