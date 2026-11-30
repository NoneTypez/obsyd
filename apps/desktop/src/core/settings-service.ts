import type { Lang } from "./i18n/lang";

/** What «About» shows of the build. */
export interface AboutInfo {
  version: string;
}

/**
 * The general settings of the core (S01, ADR 0096). The language is kept in the core's preferences file, readable
 * before the vault opens, so the access screens start in it; `setLanguage` also sets the language of the notices.
 */
export interface SettingsService {
  language: () => Promise<Lang>;
  setLanguage: (lang: Lang) => Promise<null>;
  about: () => Promise<AboutInfo>;
}
