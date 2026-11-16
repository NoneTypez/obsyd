import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { CATALOGS } from "./catalog";
import { DEFAULT_LANG, type Lang } from "./lang";
import { type Catalogs, createTranslator, type Translator } from "./translator";

interface I18nState {
  translator: Translator;
  setLanguage: (lang: Lang) => void;
}

const I18nContext = createContext<I18nState | undefined>(undefined);

interface I18nProviderProps {
  /** The first language; English unless told otherwise. */
  initial?: Lang | undefined;
  /** Replaces the real string catalog (tests). */
  catalogs?: Catalogs | undefined;
  children: ReactNode;
}

export function I18nProvider({
  initial = DEFAULT_LANG,
  catalogs = CATALOGS,
  children,
}: I18nProviderProps) {
  const [lang, setLanguage] = useState<Lang>(initial);
  const value = useMemo(
    () => ({ translator: createTranslator(lang, catalogs), setLanguage }),
    [lang, catalogs],
  );

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function useI18n(hook: string): I18nState {
  const state = useContext(I18nContext);
  if (!state) throw new Error(`${hook} must be used inside an I18nProvider`);
  return state;
}

/** The translator of the current language: `t(key, vars)` and `plural(key, count, vars)`. */
export function useT(): Translator {
  return useI18n("useT").translator;
}

/** The current language and the way to change it (only the settings screen calls setLanguage). */
export function useLanguage(): { lang: Lang; setLanguage: (lang: Lang) => void } {
  const { translator, setLanguage } = useI18n("useLanguage");
  return { lang: translator.lang, setLanguage };
}
