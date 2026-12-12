import type { ActiveRun, CoreServices } from "../services";
import { accessPreset, stubVaultStart } from "./access-presets";
import { parseDevParams } from "./dev-params";
import { exportPreset } from "./export-presets";
import { batchPreset, createStubBatch } from "./stub-batch";
import { createStubDashboard, type LayoutStorage } from "./stub-dashboard";
import { createStubPositions } from "./stub-dashboard-tiles";
import { createStubDeposits } from "./stub-deposits";
import { createStubEvm } from "./stub-evm";
import { cardPreset } from "./stub-exchange-card";
import { createStubExchanges, exchangesPreset } from "./stub-exchanges";
import { createStubExport } from "./stub-export";
import { createStubLog, logPreset } from "./stub-log";
import { createStubNet } from "./stub-net";
import { createStubPlugins, pluginsPreset } from "./stub-plugins";
import { createStubPortfolio } from "./stub-portfolio";
import { profilePagePreset } from "./stub-profile-page";
import { createStubProfiles, profilesPreset } from "./stub-profiles";
import { projectPagePreset } from "./stub-project-page";
import { createStubProjects, projectsPreset } from "./stub-projects";
import { createStubProxies, StubProxyBook } from "./stub-proxies";
import { runCardPreset } from "./stub-run-card";
import { runNewPreset } from "./stub-run-new";
import { createStubRuns, runsPreset } from "./stub-runs";
import { createStubSettings, onSettings, settingsPreset, settingsProxies } from "./stub-settings";
import { createStubSpot } from "./stub-spot";
import { createStubTransfer } from "./stub-transfer";
import { createStubTransfers } from "./stub-transfers";
import { createStubUpdates } from "./stub-updates";
import { createStubVault } from "./stub-vault";
import { createStubWallets, walletsPreset } from "./stub-wallets";

/** The stand-in for the Rust core in the browser (`pnpm dev` and the `stub` build mode). */
/** `storage` keeps what the stub window should keep across a reload (the dashboard layout, B05). */
export function createStubCore(search: string, storage: LayoutStorage | null = null): CoreServices {
  const selection = parseDevParams(search);
  const proxyBook = new StubProxyBook(settingsProxies(selection));
  const dev = {
    ...selection,
    access: accessPreset(selection.screen, selection.state),
    batch: batchPreset(selection),
    exchanges: exchangesPreset(selection),
    exchangeCard: cardPreset(selection),
    exporting: exportPreset(selection),
    log: logPreset(selection),
    plugins: pluginsPreset(selection),
    profiles: profilesPreset(selection),
    profilePage: profilePagePreset(selection),
    projects: projectsPreset(selection),
    projectPage: projectPagePreset(selection),
    runs: runsPreset(selection),
    runNew: runNewPreset(selection),
    runCard: runCardPreset(selection),
    settings: settingsPreset(selection),
    wallets: walletsPreset(selection),
  };
  return {
    batch: createStubBatch(selection),
    dashboard: createStubDashboard(selection, storage),
    deposits: createStubDeposits(selection),
    dev,
    evm: createStubEvm(),
    exchanges: createStubExchanges(selection),
    export: createStubExport(selection.state, selection.lang, { listing: onSettings(selection) }),
    log: createStubLog(selection),
    net: createStubNet(dev),
    plugins: createStubPlugins(selection),
    portfolio: createStubPortfolio(selection),
    positions: createStubPositions(selection),
    profiles: createStubProfiles(selection, proxyBook),
    projects: createStubProjects(selection),
    proxies: createStubProxies(proxyBook, onSettings(selection) ? selection.state : undefined),
    runs: createStubRuns(selection),
    settings: createStubSettings(selection.lang, selection),
    shell: {
      runsActive: quiet(selection, "runs") ? 0 : DEMO_RUNS.length,
      logErrors: quiet(selection, "log") ? 0 : 3,
      runs: DEMO_RUNS,
    },
    spot: createStubSpot(selection),
    transfer: createStubTransfer(selection.overlay),
    transfers: createStubTransfers(),
    updates: createStubUpdates(selection),
    vault: createStubVault(...stubVaultStart(selection.screen, selection.state)),
    wallets: createStubWallets(selection),
  };
}

// The reference hides the counter of the screen it shows in its empty, loading and error states (app.js `quiet`).
function quiet(
  dev: { screen: string | undefined; state: string | undefined },
  screen: string,
): boolean {
  return dev.screen === screen && ["empty", "loading", "error"].includes(dev.state ?? "");
}

/** The two runs of the reference (prototype data.js): proper names and fictional figures. */
const DEMO_RUNS: ActiveRun[] = [
  {
    id: "r1",
    project: "Nebula L2",
    plugin: "claim",
    done: 62,
    total: 100,
    spentCents: 41200n,
    limitCents: 80000n,
    minutesLeft: 84,
  },
  {
    id: "r2",
    project: "Helix Lend",
    plugin: "daily",
    done: 38,
    total: 50,
    spentCents: 9600n,
    limitCents: 30000n,
    minutesLeft: 310,
  },
];
