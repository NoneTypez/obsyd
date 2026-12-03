import { commands, events } from "../bindings";
import type { SettingsService } from "../settings-service";

/** The settings of the Rust core: the language file and the version (S01), the own sources of the networks (S02). */
export function settingsCore(): SettingsService {
  return {
    language: () => commands.getLanguage(),
    setLanguage: (lang) => commands.setLanguage(lang),
    about: async () => ({ version: (await commands.coreInfo()).version }),
    sources: () => commands.listNetworkSources(),
    checkSource: (draft) => commands.checkNetworkSource(draft),
    saveChecked: () => commands.saveCheckedSource(),
    forgetChecked: () => commands.forgetCheckedSource(),
    checkOne: (network) => commands.checkSource(network),
    details: () => commands.sourceDetails(),
    revealKey: (network, password) => commands.revealSourceKey(network, password),
    onRevealExpired: (listener) => {
      const listening = events.revealExpired.listen((event) => listener(event.payload.id));
      return () => {
        void listening.then((stop) => stop());
      };
    },
  };
}
