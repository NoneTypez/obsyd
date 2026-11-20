import { render } from "@testing-library/react";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { ProfilesOverview, ProfilesService } from "../../core/profiles-service";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { DEMO_GROUPS, demoProfiles } from "../../core/stub/profiles-demo";
import { PageActionsSlot } from "../../ui/PageHead";
import { ProfilesPage } from "./ProfilesPage";

/** The reference vault: the eight demo profiles with the groups and counts of the panel. */
export function demoOverview(over: Partial<ProfilesOverview> = {}): ProfilesOverview {
  return { profiles: demoProfiles("normal"), ...DEMO_GROUPS, ...over };
}

/** A profiles service that answers with `overview` (later answers may change) and records its calls. */
export function fakeProfiles(...answers: ProfilesOverview[]): ProfilesService & {
  list: ReturnType<typeof vi.fn>;
} {
  let call = 0;
  return {
    list: vi.fn(() => {
      const answer = answers[Math.min(call, answers.length - 1)] ?? demoOverview();
      call += 1;
      return Promise.resolve(answer);
    }),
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
