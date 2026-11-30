import type { Lang } from "../i18n/lang";
import type { SettingsService } from "../settings-service";

/** The reference's version of the application (`D.settings.version`). */
const DEMO_VERSION = "0.1.0";

/** The general settings of the stub core: the language of the reference, then the chosen one, in memory. */
export function createStubSettings(start: Lang | undefined): SettingsService {
  let language: Lang = start ?? "en";
  return {
    language: async () => language,
    setLanguage: async (lang) => {
      language = lang;
      return null;
    },
    about: async () => ({ version: DEMO_VERSION }),
  };
}
