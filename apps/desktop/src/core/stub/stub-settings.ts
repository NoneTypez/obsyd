import type { Lang } from "../i18n/lang";
import type { NetworkSource, SettingsService, SourceDetails } from "../settings-service";
import type { ScreenSelection } from "./dev-params";
import {
  DEMO_CHECK_MS,
  DEMO_SOURCE_KEY,
  demoCheck,
  demoNetworkSources,
  demoSourceDetails,
} from "./settings-sources-demo";
import { type EvmPreset, evmPreset } from "./stub-evm";
import { STUB_PASSWORD } from "./stub-vault";

/** The reference's version of the application (`D.settings.version`). */
const DEMO_VERSION = "0.1.0";
const KEY_VISIBLE_MS = 20_000;

/** The reference's ids of networks (`target=`) as network keys. */
const TARGETS: Record<string, string> = { ethereum: "evm:1", sui: "sui" };

export type SourceStep = "edit" | "checking" | "ok" | "fail";

/** Which dialog or toast the settings screen opens with in a reference state (S02). */
export type SettingsDialog =
  | { kind: "source"; network: string; step: SourceStep; replyMs: number }
  | { kind: "key"; network: string; shown?: { password: string; shownFor: number } }
  | { kind: "evm"; start?: EvmPreset | undefined }
  | { kind: "check"; network: string };

export interface SettingsPreset {
  dialog: SettingsDialog | undefined;
}

const SOURCE_STEPS: Record<string, SourceStep> = {
  "st-net-edit": "edit",
  "st-net-checking": "checking",
  "st-net-ok": "ok",
  "st-net-fail": "fail",
};

function dialogOf(overlay: string | undefined, network: string): SettingsDialog | undefined {
  const step = overlay === undefined ? undefined : SOURCE_STEPS[overlay];
  if (step) return { kind: "source", network, step, replyMs: DEMO_CHECK_MS };
  if (overlay === "st-apikey-reveal") return { kind: "key", network };
  if (overlay === "st-apikey-shown")
    return { kind: "key", network, shown: { password: STUB_PASSWORD, shownFor: 20 } };
  if (overlay === "evm-add") return { kind: "evm", start: evmPreset(overlay) };
  if (overlay === "st-check") return { kind: "check", network };
  return undefined;
}

export function settingsPreset(dev: ScreenSelection): SettingsPreset | undefined {
  if (dev.screen !== "settings") return undefined;
  const network = TARGETS[dev.extra.target ?? "ethereum"] ?? "evm:1";
  return { dialog: dialogOf(dev.overlay, network) };
}

/** A promise that never settles: the loading state of the reference. */
const forever = <T>() => new Promise<T>(() => undefined);
const failing = <T>() => Promise.reject<T>(new Error("stub"));

function read<T>(state: string | undefined, value: () => T): Promise<T> {
  if (state === "loading") return forever();
  if (state === "error") return failing();
  return Promise.resolve(value());
}

/**
 * The settings of the stub core: the language of the reference, then the chosen one, in memory (S01); the
 * reference's networks and data sources, a check that always answers, the reference's key after the stub password
 * (S02). `selection` names the reference state.
 */
export function createStubSettings(
  start: Lang | undefined,
  selection?: Pick<ScreenSelection, "state" | "extra">,
): SettingsService {
  let language: Lang = start ?? "en";
  const state = selection?.state;
  const rows = (): NetworkSource[] => demoNetworkSources(state === "long" ? "long" : "normal");
  const details = (): SourceDetails =>
    demoSourceDetails(selection?.extra.net === "off", selection?.extra.tab === "networks");
  return {
    language: async () => language,
    setLanguage: async (lang) => {
      language = lang;
      return null;
    },
    about: async () => ({ version: DEMO_VERSION }),
    sources: () => read(state, rows),
    details: () => read(state, details),
    checkSource: async () => ({ replyMs: DEMO_CHECK_MS }),
    saveChecked: async () => null,
    forgetChecked: async () => null,
    checkOne: async (network) => {
      const ms = demoCheck(network);
      if (ms === null) throw { kind: "NoAnswer" };
      return { replyMs: ms };
    },
    revealKey: async (_network, password) => {
      if (password !== STUB_PASSWORD) throw { kind: "WrongPassword" };
      return { id: 7, value: DEMO_SOURCE_KEY, hideAfterMs: KEY_VISIBLE_MS };
    },
    onRevealExpired: () => () => undefined,
  };
}
