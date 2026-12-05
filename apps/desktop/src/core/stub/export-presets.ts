import type { ExportSet } from "../bindings";
import { CATALOGS } from "../i18n/catalog";
import type { ScreenSelection } from "./dev-params";
import demo from "./export-demo.json";
import { STUB_EXPORT_PASSWORD } from "./stub-export";

/** How the export dialog opens in a reference state (prototype screens/exports.js). */
export interface ExportPreset {
  start: {
    sets: ExportSet[];
    focus?: ExportSet;
    columns?: Partial<Record<ExportSet, string[]>>;
    secrets?: boolean;
    password?: string;
    word?: string;
  };
  /** The rows selected in the table (`sel=`), for the table's own set. */
  scope?: { set: ExportSet; ids: string[] };
  /** The result states: the dialog exports at once and shows what was written. */
  submit: boolean;
}

type Start = ExportPreset["start"];

const ALL = demo.normal.map((entry) => entry.set as ExportSet);
const SECRET_SETS: ExportSet[] = ["wallets", "profiles", "exchanges", "settings"];
/**
 * The journal's export (L02, prototype exports.js `family("log-export")`, `family("log-export-audit")`). The
 * reference's `log-export-done` is the run log's result on either tab (its shot `log-audit__normal-log-export-done`
 * too); the page itself exports the set of the open tab.
 */
function logPreset(overlay: string): ExportPreset | undefined {
  if (overlay !== "log-export" && overlay !== "log-export-audit" && overlay !== "log-export-done") {
    return undefined;
  }
  const set: ExportSet = overlay === "log-export-audit" ? "audit" : "run_events";
  return { start: { sets: [set], focus: set }, submit: overlay === "log-export-done" };
}

/**
 * The overlays of the tables: the set each table shows (prototype exports.js `family(...)`; O02). A card exports
 * the set of its open tab; a tab of its own with no set falls back as the prototype does.
 */
const TABLES: Record<string, (dev: ScreenSelection) => ExportSet> = {
  export: () => "wallets",
  "profile-export": () => "profiles",
  "exchange-export": (dev) =>
    dev.extra.tab === "balances"
      ? "exchange_balances"
      : dev.extra.tab === "addresses"
        ? "exchange_addresses"
        : "exchanges",
  "project-export": (dev) => {
    if (dev.screen === "projects") return "projects";
    if (dev.extra.tab === "volume") return "project_volume";
    return dev.extra.tab === "notes" ? "projects" : "project_tasks";
  },
  "run-export": () => "runs",
  "plugin-export": () => "plugins",
};
/** The Data tab of Settings: its own choices (prototype exports.js, `data-export-*`). */
const DATA: Record<string, Start> = {
  "data-export": { sets: [], focus: "wallets" },
  "data-export-all": { sets: ALL, focus: "wallets" },
  "data-export-select": {
    sets: ["wallets", "transactions", "run_events"],
    focus: "transactions",
    columns: { transactions: ["wallet", "hash", "token", "amount", "status", "time"] },
  },
  "data-export-keys": { sets: SECRET_SETS, focus: "profiles", secrets: true },
  "data-export-done": { sets: ALL, focus: "wallets" },
  "data-export-done-keys": { sets: SECRET_SETS, focus: "profiles", secrets: true },
};
const STEPS = ["", "-keys", "-keys-ready", "-done", "-done-keys"];

function typed(dev: ScreenSelection): Pick<Start, "password" | "word"> {
  return { password: STUB_EXPORT_PASSWORD, word: CATALOGS[dev.lang]["wl.exp.keys.word"] ?? "" };
}

function tablePreset(dev: ScreenSelection, prefix: string, step: string): ExportPreset {
  const set = (TABLES[prefix] as (dev: ScreenSelection) => ExportSet)(dev);
  const secrets = step.includes("keys");
  const start: Start = {
    sets: [set],
    focus: set,
    ...(secrets ? { secrets } : {}),
    ...(step === "-keys-ready" || step === "-done-keys" ? typed(dev) : {}),
  };
  const ids = dev.extra.sel?.split(",").filter(Boolean) ?? [];
  return {
    start,
    ...(ids.length > 0 ? { scope: { set, ids } } : {}),
    submit: step.startsWith("-done"),
  };
}

function dataPreset(dev: ScreenSelection, overlay: string): ExportPreset | undefined {
  const ready = overlay === "data-export-keys-ready";
  const start = DATA[ready ? "data-export-keys" : overlay];
  if (!start) return undefined;
  const withWord = ready || overlay === "data-export-done-keys";
  return {
    start: withWord ? { ...start, ...typed(dev) } : start,
    submit: overlay.startsWith("data-export-done"),
  };
}

/** The export dialog of a reference state, or `undefined` when the overlay is not one of it. */
export function exportPreset(dev: ScreenSelection): ExportPreset | undefined {
  const overlay = dev.overlay ?? "";
  if (overlay.startsWith("data-export")) return dataPreset(dev, overlay);
  if (overlay.startsWith("log-export")) return logPreset(overlay);
  for (const prefix of Object.keys(TABLES)) {
    const step = overlay.slice(prefix.length);
    if (overlay.startsWith(prefix) && STEPS.includes(step)) return tablePreset(dev, prefix, step);
  }
  return undefined;
}
