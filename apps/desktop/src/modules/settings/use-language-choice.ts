import { useCallback } from "react";
import { useLanguage } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { useService } from "../../core/services";

/**
 * The one place that changes the language of the window (S01, criterion 1): the window switches at once, then the
 * core keeps the choice for the next start (ADR 0096). A write the core refuses leaves the language of this run.
 */
export function useLanguageChoice(): { lang: Lang; choose: (lang: Lang) => void } {
  const { lang, setLanguage } = useLanguage();
  const settings = useService("settings");
  const choose = useCallback(
    (next: Lang) => {
      if (next === lang) return;
      setLanguage(next);
      void settings?.setLanguage(next).catch(() => undefined);
    },
    [lang, setLanguage, settings],
  );
  return { lang, choose };
}
