import type { PluginCheck, PluginPage, PluginRow, PluginsService } from "../plugins-service";
import type { ScreenSelection } from "./dev-params";
import { demoPluginPage } from "./plugin-page-demo";
import { DEMO_ADAPTERS, DEMO_INSTALL, demoPlugins } from "./plugins-demo";

/** The steps of the install wizard a reference state opens at (prototype `plugin-install[-step]`). */
export const INSTALL_STEPS = [
  "pick",
  "picked",
  "checking",
  "confirm",
  "error",
  "mismatch",
] as const;
export type InstallStart = (typeof INSTALL_STEPS)[number];
export type InstallKind = "plugin" | "adapter";

/** How the plugins screen opens in a reference state: the tab, the status filter, and a menu, dialog or toast. */
export interface PluginsPreset {
  tab: "plugins" | "adapters";
  filter: "all" | "on" | "off";
  /** The row whose «⋯» menu stands open. */
  menu?: string;
  /** The row whose «Disable» dialog is open. */
  off?: string;
  /** The row the «enabled» toast names (a still: the list does not change). */
  enabled?: string;
  /** The row whose deletion dialog is open. */
  remove?: string;
  /** The wizard, the step it opens at and the hash the reference typed (the confirmation and the mismatch). */
  install?: { kind: InstallKind; start: InstallStart; expected: string };
  /** The package the «installed» toast names (a still: the list does not change). */
  installed?: string;
}

const FILTERS = ["all", "on", "off"] as const;
const ADAPTER = DEMO_ADAPTERS[0]?.id ?? "";

function installOf(overlay: string): PluginsPreset["install"] {
  const match = /^(plugin|adapter)-install(?:-(\w+))?$/.exec(overlay);
  if (!match) return undefined;
  const start = INSTALL_STEPS.find((step) => step === (match[2] ?? "pick"));
  if (!start) return undefined;
  const kind = match[1] as InstallKind;
  const typed: Partial<Record<InstallStart, string>> = {
    confirm: DEMO_INSTALL[kind].package.hash,
    mismatch: DEMO_INSTALL.expected,
  };
  return { kind, start, expected: typed[start] ?? "" };
}

function overlayOf(preset: PluginsPreset, overlay: string, target: string | undefined): void {
  const [kind, what] = overlay.split("-");
  const row = kind === "adapter" ? ADAPTER : target;
  if (what === "installed") preset.installed = DEMO_INSTALL[kind as InstallKind].package.name;
  if (!row) return;
  if (what === "menu") preset.menu = row;
  if (what === "off") preset.off = row;
  if (what === "enabled") preset.enabled = row;
  if (what === "delete") preset.remove = row;
}

/** The list (PL04) or the card of one plugin (PL05, its «Disable» and deletion dialogs). */
export function pluginsPreset(dev: ScreenSelection): PluginsPreset | undefined {
  if (dev.screen !== "plugins" && dev.screen !== "plugin") return undefined;
  const filter = FILTERS.find((known) => known === dev.extra.group) ?? "all";
  const preset: PluginsPreset = {
    tab: dev.extra.tab === "adapters" ? "adapters" : "plugins",
    filter,
  };
  const overlay = dev.overlay ?? "";
  const install = installOf(overlay);
  if (install) preset.install = install;
  else overlayOf(preset, overlay, dev.extra.target);
  return preset;
}

function listOf(state: string | undefined, card: boolean): PluginRow[] {
  if (state === "empty" && !card) return [];
  return [...demoPlugins(state === "long" ? "long" : "normal"), ...DEMO_ADAPTERS];
}

const never = <T>() => new Promise<T>(() => undefined);

function checkOf(
  overlay: string,
  kind: InstallKind,
  expected: string | null,
): Promise<PluginCheck> {
  const demo = DEMO_INSTALL[kind];
  const files = demo.folder.files;
  if (overlay.endsWith("-checking")) return never();
  if (overlay.endsWith("-error")) {
    const problems = DEMO_INSTALL.badFields.map((field) => ({
      code: "manifest" as const,
      rule: "missing" as const,
      file: "manifest.json",
      line: null,
      field,
    }));
    return Promise.resolve({ Refused: { problems, files } });
  }
  if (overlay.endsWith("-mismatch")) {
    return Promise.resolve({ Mismatch: { computed: DEMO_INSTALL.mismatch, files } });
  }
  return Promise.resolve({ Passed: { ...demo.package, expected: expected !== null } });
}

/** The row an install of the demo package of `kind` adds: off, as a fresh install is. */
function installedRow(kind: InstallKind): PluginRow {
  const pkg = DEMO_INSTALL[kind].package;
  return {
    id: pkg.key,
    key: pkg.key,
    name: pkg.name,
    description: pkg.description,
    version: pkg.version,
    hash: pkg.hash,
    kind: pkg.kind,
    requests: pkg.requests,
    enabled: false,
    usedIn: 0,
    installedAt: "2026-11-13T18:00:00",
    testedAt: null,
  };
}

/** A reference card reads the list in every state (its head stands) and holds or refuses only its page. */
function pageOf(state: string | undefined, card: boolean, known: boolean, id: string) {
  if (card && state === "loading") return never<PluginPage>();
  if (card && state === "error") return Promise.reject("Storage");
  if (!known) return Promise.reject("UnknownPlugin");
  return Promise.resolve(demoPluginPage(id));
}

/**
 * The plugins of the stub core: the reference list in memory, the wizard over the demo package of the tab (the
 * reference step decides what the check answers), the switch and the deletion.
 */
export function createStubPlugins(dev: ScreenSelection): PluginsService {
  const { state } = dev;
  const overlay = dev.overlay ?? "";
  const kind: InstallKind = dev.extra.tab === "adapters" ? "adapter" : "plugin";
  const card = dev.screen === "plugin";
  let rows = listOf(state, card);
  let chosen = false;
  let checked = false;
  const find = (id: string) => rows.find((row) => row.id === id);
  return {
    list: () => {
      if (!card && state === "loading") return never();
      if (!card && state === "error") return Promise.reject("Storage");
      return Promise.resolve(rows.map((row) => ({ ...row })));
    },
    page: (id) => pageOf(state, card, find(id) !== undefined, id),
    pickFolder: () => {
      chosen = true;
      checked = false;
      return Promise.resolve(DEMO_INSTALL[kind].folder);
    },
    check: async (expected) => {
      if (!chosen) throw "NoFolder";
      const answer = await checkOf(overlay, kind, expected);
      checked = "Passed" in answer;
      return answer;
    },
    install: () => {
      if (!checked) return Promise.reject("NoFolder");
      const row = installedRow(kind);
      rows = [...rows.filter((known) => known.id !== row.id), row];
      chosen = checked = false;
      return Promise.resolve({ id: row.id, name: row.name, enabled: false });
    },
    forget: () => {
      chosen = checked = false;
      return Promise.resolve();
    },
    setEnabled: (id, enabled) => {
      const row = find(id);
      if (!row) return Promise.reject("UnknownPlugin");
      row.enabled = enabled;
      return Promise.resolve(null);
    },
    remove: (id) => {
      if (!find(id)) return Promise.reject("UnknownPlugin");
      rows = rows.filter((row) => row.id !== id);
      return Promise.resolve(null);
    },
  };
}
