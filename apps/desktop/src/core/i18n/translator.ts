import { formatNumber } from "../format";
import { type Lang, localeOf } from "./lang";

export type { Lang } from "./lang";

export type Catalog = Record<string, string>;
export type Catalogs = Record<Lang, Catalog>;
export type Vars = Record<string, string | number>;

export class MissingKeyError extends Error {
  constructor(key: string, lang: Lang) {
    super(`missing string "${key}" for language ${lang}`);
  }
}

export interface Translator {
  lang: Lang;
  t: (key: string, vars?: Vars) => string;
  /** Picks key.one / key.few / key.many / key.other by Intl.PluralRules; {count} is the formatted number. */
  plural: (key: string, count: number, vars?: Vars) => string;
}

export interface TranslatorOptions {
  /** A missing key throws (dev and tests) instead of showing a marker. */
  strict?: boolean;
}

function fill(template: string, vars?: Vars): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = vars?.[name];
    return value === undefined ? whole : String(value);
  });
}

export function createTranslator(
  lang: Lang,
  catalogs: Catalogs,
  options: TranslatorOptions = {},
): Translator {
  const strict = options.strict ?? !import.meta.env.PROD;
  const strings = catalogs[lang];

  const t = (key: string, vars?: Vars): string => {
    const template = strings[key];
    if (template !== undefined) return fill(template, vars);
    if (strict) throw new MissingKeyError(key, lang);
    console.error(`missing string "${key}" for language ${lang}`);
    return `⟦${key}⟧`;
  };

  const plural = (key: string, count: number, vars?: Vars): string => {
    const category = new Intl.PluralRules(localeOf(lang)).select(count);
    const form = `${key}.${category}` in strings ? `${key}.${category}` : `${key}.other`;
    return t(form, { count: formatNumber(lang, count), ...vars });
  };

  return { lang, t, plural };
}
