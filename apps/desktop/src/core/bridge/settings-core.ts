import { commands } from "../bindings";
import type { SettingsService } from "../settings-service";

/** The general settings of the Rust core (S01): the language file and the version of the build. */
export function settingsCore(): SettingsService {
  return {
    language: () => commands.getLanguage(),
    setLanguage: (lang) => commands.setLanguage(lang),
    about: async () => ({ version: (await commands.coreInfo()).version }),
  };
}
