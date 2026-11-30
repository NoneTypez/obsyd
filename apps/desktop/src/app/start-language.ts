import { DEFAULT_LANG, type Lang } from "../core/i18n/lang";
import type { CoreServices } from "../core/services";

/**
 * The language the window starts in (S01, ADR 0096): the reference's in the stub core, otherwise the one the core
 * keeps — readable before the vault opens, so the access screens are in it too —, English when nothing answers.
 */
export async function startLanguage(services: Partial<CoreServices>): Promise<Lang> {
  if (services.dev) return services.dev.lang;
  try {
    return (await services.settings?.language()) ?? DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}
