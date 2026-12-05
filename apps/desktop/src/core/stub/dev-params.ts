import type { Lang } from "../i18n/lang";
import type { AccessPreset } from "./access-presets";
import type { ExportPreset } from "./export-presets";
import states from "./states.json";
import type { BatchPreset } from "./stub-batch";
import type { CardPreset } from "./stub-exchange-card";
import type { ExchangesPreset } from "./stub-exchanges";
import type { LogPreset } from "./stub-log";
import type { PluginsPreset } from "./stub-plugins";
import type { ProfilePagePreset } from "./stub-profile-page";
import type { ProfilesPreset } from "./stub-profiles";
import type { ProjectPagePreset } from "./stub-project-page";
import type { ProjectsPreset } from "./stub-projects";
import type { RunCardPreset } from "./stub-run-card";
import type { RunNewPreset } from "./stub-run-new";
import type { RunsPreset } from "./stub-runs";
import type { SettingsPreset } from "./stub-settings";
import type { WalletsPreset } from "./stub-wallets";

/** What the stub core is told through the URL: which reference screen and state to show. */
export interface ScreenSelection {
  screen: string | undefined;
  state: string | undefined;
  overlay: string | undefined;
  lang: Lang;
  /** The other reference parameters (tab, target, net, freeze and so on). */
  extra: Record<string, string>;
  /** How the batch screen opens in the reference state (B01); set by the stub core. */
  batch?: BatchPreset | undefined;
  /** How the access screens are filled for the reference state (A01); set by the stub core. */
  access?: AccessPreset | undefined;
  /** How the exchanges screen opens in the reference state (E02); set by the stub core. */
  exchanges?: ExchangesPreset | undefined;
  /** How an exchange card opens in the reference state (E03); set by the stub core. */
  exchangeCard?: CardPreset | undefined;
  /** The export dialog a reference state opens over its page (C08, O02); set by the stub core. */
  exporting?: ExportPreset | undefined;
  /** How the journal opens in the reference state (L01); set by the stub core. */
  log?: LogPreset | undefined;
  /** How the plugins screen opens in the reference state (PL04); set by the stub core. */
  plugins?: PluginsPreset | undefined;
  /** How the profiles screen opens in the reference state (P01); set by the stub core. */
  profiles?: ProfilesPreset | undefined;
  /** How the projects screen opens in the reference state (J01); set by the stub core. */
  projects?: ProjectsPreset | undefined;
  /** Which dialog or task menu the project card opens with in the reference state (J02); set by the stub core. */
  projectPage?: ProjectPagePreset | undefined;
  /** Which dialog of P04 the page of a profile opens with in the reference state; set by the stub core. */
  profilePage?: ProfilePagePreset | undefined;
  /** How the runs screen opens in the reference state (RN02); set by the stub core. */
  runs?: RunsPreset | undefined;
  /** Which dialog the run card opens with in the reference state (RN04); set by the stub core. */
  runCard?: RunCardPreset | undefined;
  /** Which dialog or toast the settings screen opens with in the reference state (S02); set by the stub core. */
  settings?: SettingsPreset | undefined;
  /** How the new-run wizard opens in the reference state (RN03); set by the stub core. */
  runNew?: RunNewPreset | undefined;
  /** How the wallets screen opens in the reference state (W01); set by the stub core. */
  wallets?: WalletsPreset | undefined;
}

const KNOWN = new Set(["screen", "state", "overlay", "lang"]);

export function parseDevParams(search: string): ScreenSelection {
  const query = new URLSearchParams(search);
  const extra: Record<string, string> = {};
  for (const [key, value] of query) {
    if (!KNOWN.has(key)) extra[key] = value;
  }
  return {
    screen: query.get("screen") ?? undefined,
    state: query.get("state") ?? undefined,
    overlay: query.get("overlay") ?? undefined,
    lang: query.get("lang") === "ru" ? "ru" : "en",
    extra,
  };
}

/** True when the screen and state exist in the reference state list (states.json). */
export function isKnownState(selection: ScreenSelection): boolean {
  return states.some(
    (entry) => entry.screen === selection.screen && entry.state === selection.state,
  );
}
