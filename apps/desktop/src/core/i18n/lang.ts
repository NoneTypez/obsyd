export type Lang = "en" | "ru";

export const DEFAULT_LANG: Lang = "en";

/** The Intl locale used for a language. */
export function localeOf(lang: Lang): string {
  return lang === "ru" ? "ru-RU" : "en-US";
}
