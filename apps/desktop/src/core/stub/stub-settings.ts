import type { Lang } from "../i18n/lang";
import type { NetworkSource, SettingsService, SourceDetails } from "../settings-service";
import type { ScreenSelection } from "./dev-params";
import { type DemoProxy, demoSettingsProxies } from "./settings-proxies-demo";
import {
  DEMO_CHECK_MS,
  DEMO_SOURCE_KEY,
  demoCheck,
  demoNetworkSources,
  demoSourceDetails,
} from "./settings-sources-demo";
import { type EvmPreset, evmPreset } from "./stub-evm";
import { type ProxyNewStart, proxyNewStart } from "./stub-proxies";
import { STUB_BACKUP_PASSWORD, STUB_NEW_RECOVERY_KEY, STUB_PASSWORD } from "./stub-vault";

/** The reference's version of the application (`D.settings.version`). */
const DEMO_VERSION = "0.1.0";
const KEY_VISIBLE_MS = 20_000;

/** The reference's ids of networks (`target=`) as network keys. */
const TARGETS: Record<string, string> = { ethereum: "evm:1", sui: "sui" };

export type SourceStep = "edit" | "checking" | "ok" | "fail";

/** Which dialog or toast the settings screen opens with in a reference state (S02). */
export type SettingsDialog =
  | { kind: "source"; network: string; step: SourceStep; replyMs: number }
  | {
      kind: "key";
      network: string;
      shown?: { password: string; shownFor: number };
      /** A reference state keeps the focus out of the field for the still shot. */
      still?: true;
    }
  | { kind: "evm"; start?: EvmPreset | undefined }
  | { kind: "check"; network: string }
  | { kind: "proxy"; step: ProxyStep; target: string; start?: ProxyNewStart | undefined }
  | { kind: "security"; step: SecurityStep; typed: SecurityTyped; key?: string };

/** What the reference's dialog shows typed (prototype `passwordDialog`, `keyDialog`): fictional values only. */
export interface SecurityTyped {
  current: string;
  next: string;
}

/**
 * The security tab's reference states: the two dialogs of S04, each with its wrong password, and the new key; the
 * backup's export and restore of S05, each with its refusal and the toast of its success.
 */
export type SecurityStep =
  | "password"
  | "password-error"
  | "key"
  | "key-error"
  | "key-shown"
  | BackupStep;

export type BackupStep =
  | "export"
  | "export-error"
  | "export-done"
  | "restore"
  | "restore-error"
  | "restore-done";

const SECURITY_STEPS: readonly SecurityStep[] = [
  "password",
  "password-error",
  "key",
  "key-error",
  "key-shown",
  "export",
  "export-error",
  "export-done",
  "restore",
  "restore-error",
  "restore-done",
];

// check:secrets-allow: the fictional passwords of the prototype's dialogs, they open nothing
const REFERENCE_WRONG = "harbor-lamp-4820";
const REFERENCE_NEXT = "harbor-lamp-4821";

/**
 * What the backup's states show typed: the reference's password in the dialogs; a success is reached by the stub's
 * own calls, with its master password for the export and the demo backup's password and the word for the restore.
 */
function backupTyped(step: BackupStep): SecurityTyped {
  if (step === "export-done") return { current: STUB_PASSWORD, next: "" };
  if (step === "restore-done") return { current: STUB_BACKUP_PASSWORD, next: "REPLACE" };
  return { current: REFERENCE_NEXT, next: "" };
}

const isBackup = (step: SecurityStep): step is BackupStep =>
  step.startsWith("export") || step.startsWith("restore");

function securityDialog(overlay: string | undefined): SettingsDialog | undefined {
  const step = SECURITY_STEPS.find((s) => overlay === `st-${s}`);
  if (!step) return undefined;
  if (isBackup(step)) return { kind: "security", step, typed: backupTyped(step) };
  const wrong = step.endsWith("-error") ? REFERENCE_WRONG : "";
  const next = step.startsWith("password") ? REFERENCE_NEXT : "";
  const key = step === "key-shown" ? { key: STUB_NEW_RECOVERY_KEY } : {};
  return { kind: "security", step, typed: { current: wrong, next }, ...key };
}

/** The proxies tab's reference states (S03): «New proxy», a row's menu, «Edit», a check's toast, «Delete». */
export type ProxyStep = "new" | "menu" | "edit" | "check" | "delete";

const PROXY_STEPS: Record<string, ProxyStep> = {
  "st-px-menu": "menu",
  "st-px-edit": "edit",
  "st-px-check": "check",
  "st-px-delete": "delete",
  "st-px-delete-free": "delete",
};

export interface SettingsPreset {
  dialog: SettingsDialog | undefined;
}

const SOURCE_STEPS: Record<string, SourceStep> = {
  "st-net-edit": "edit",
  "st-net-checking": "checking",
  "st-net-ok": "ok",
  "st-net-fail": "fail",
};

function proxyDialog(overlay: string | undefined, target: string): SettingsDialog | undefined {
  const start = proxyNewStart(overlay);
  if (start) return { kind: "proxy", step: "new", target, start };
  const step = overlay === undefined ? undefined : PROXY_STEPS[overlay];
  return step ? { kind: "proxy", step, target } : undefined;
}

function dialogOf(overlay: string | undefined, network: string): SettingsDialog | undefined {
  const step = overlay === undefined ? undefined : SOURCE_STEPS[overlay];
  if (step) return { kind: "source", network, step, replyMs: DEMO_CHECK_MS };
  if (overlay === "st-apikey-reveal") return { kind: "key", network, still: true };
  if (overlay === "st-apikey-shown")
    return { kind: "key", network, shown: { password: STUB_PASSWORD, shownFor: 20 } };
  if (overlay === "evm-add") return { kind: "evm", start: evmPreset(overlay) };
  if (overlay === "st-check") return { kind: "check", network };
  return undefined;
}

export function settingsPreset(dev: ScreenSelection): SettingsPreset | undefined {
  if (dev.screen !== "settings") return undefined;
  if (dev.extra.tab === "security") return { dialog: securityDialog(dev.overlay) };
  if (dev.extra.tab === "proxies")
    return { dialog: proxyDialog(dev.overlay, dev.extra.target ?? "px1") };
  const network = TARGETS[dev.extra.target ?? "ethereum"] ?? "evm:1";
  return { dialog: dialogOf(dev.overlay, network) };
}

/** The settings screen of the reference (any tab). */
export function onSettings(dev: Pick<ScreenSelection, "screen">): boolean {
  return dev.screen === "settings";
}

/** The proxies of the settings reference (S03) for the stand-in's book; none off the settings screen. */
export function settingsProxies(dev: ScreenSelection): DemoProxy[] | undefined {
  if (!onSettings(dev)) return undefined;
  return demoSettingsProxies(dev.state === "many" || dev.state === "long" ? dev.state : "normal");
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
