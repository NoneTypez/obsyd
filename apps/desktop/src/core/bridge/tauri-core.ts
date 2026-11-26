import type { BatchService } from "../batch-service";
import { commands, events } from "../bindings";
import type { DepositsService } from "../deposits-service";
import type { EvmService } from "../evm-service";
import type { ExchangesService } from "../exchanges-service";
import type { ExportService } from "../export-service";
import { localDate } from "../format";
import type { NetService } from "../net-service";
import type { PortfolioService } from "../portfolio-service";
import type { ProfilesService } from "../profiles-service";
import type { ProjectsService } from "../projects-service";
import type { ProxiesService } from "../proxies-service";
import type { VaultService } from "../services";
import type { SpotService } from "../spot-service";
import type { TransferService } from "../transfer-service";
import type { TransfersService } from "../transfers-service";
import { asChainKeys, type WalletsService } from "../wallets-service";

/** The transfers with exchanges (E06, W09): three commands that only read. */
function transfersCore(): TransfersService {
  return {
    options: (scope) => commands.transferOptions(scope),
    plan: (request) => commands.planTransfer(request),
    targets: (walletIds) => commands.transferTargets(walletIds),
  };
}

/** The batch (B01): `start` and `resume` are the only commands of the window that move money. */
function batchCore(): BatchService {
  return {
    preview: (request) => commands.previewBatch(request),
    dryRun: (request) => commands.dryRunBatch(request),
    start: (request, typed) => commands.startBatch(request, typed),
    resume: (typed) => commands.resumeBatch(typed),
    cancel: () => commands.cancelBatch().then(() => undefined),
    state: () => commands.batchState(),
    onProgress: (listener) => {
      const listening = events.batchProgress.listen((event) => listener(event.payload.state));
      return () => {
        void listening.then((stop) => stop());
      };
    },
  };
}

/** The core hides a shown secret (`RevealExpired`): the wallet key (W05) and the account secret (P04). */
function revealExpiredListener(listener: (id: number) => void): () => void {
  const listening = events.revealExpired.listen((event) => listener(event.payload.id));
  return () => {
    void listening.then((stop) => stop());
  };
}

/** The profiles and their groups (P01, P02), the page of one (P03), its accounts and edit (P04). */
/** The proxies of profiles (P05, ADR 0072): the password goes in once, with the draft of a check. */
function proxiesCore(): ProxiesService {
  return {
    list: () => commands.listProxies(),
    checkNew: (draft) => commands.checkNewProxy(draft),
    saveChecked: (profileId) => commands.saveCheckedProxy(profileId),
    forgetChecked: () => commands.forgetCheckedProxy(),
    check: (proxyId) => commands.checkProxy(proxyId),
    assign: (profileId, proxyId) => commands.setProfileProxy(profileId, proxyId),
  };
}

function profilesCore(): ProfilesService {
  return {
    list: () => commands.listProfiles(),
    groups: () => commands.listProfileGroups(),
    createGroup: (name) => commands.createProfileGroup(name),
    renameGroup: (id, name) => commands.renameProfileGroup(id, name),
    deleteGroup: (id) => commands.deleteProfileGroup(id),
    create: (profile) => commands.createProfile(profile),
    move: (profileIds, groupId) => commands.moveProfiles({ profileIds, groupId }),
    deletion: (profileIds) => commands.profileDeletion(profileIds),
    remove: (profileIds) => commands.deleteProfiles(profileIds),
    page: (profileId) => commands.profilePage(profileId),
    saveNotes: (profileId, notes) => commands.saveProfileNotes(profileId, notes),
    update: (edit) => commands.updateProfile(edit),
    addAccount: (account) => commands.addProfileAccount(account),
    updateAccount: (change) => commands.updateProfileAccount(change),
    removeAccount: (accountId) => commands.deleteProfileAccount(accountId),
    revealSecret: (accountId, password) => commands.revealAccountSecret(accountId, password),
    onRevealExpired: revealExpiredListener,
  };
}

/** The services of the Rust core, over the generated commands. The other contracts come with their tasks. */
export function createTauriCore(): {
  batch: BatchService;
  deposits: DepositsService;
  evm: EvmService;
  exchanges: ExchangesService;
  export: ExportService;
  net: NetService;
  portfolio: PortfolioService;
  profiles: ProfilesService;
  projects: ProjectsService;
  proxies: ProxiesService;
  spot: SpotService;
  transfer: TransferService;
  transfers: TransfersService;
  vault: VaultService;
  wallets: WalletsService;
} {
  return {
    batch: batchCore(),
    deposits: depositsCore(),
    evm: { add: (network) => commands.addEvmChain(network) },
    exchanges: exchangesCore(),
    export: {
      sets: () => commands.exportSets(),
      preview: (request) => commands.exportPreview(request),
      pickPlace: (sets) => commands.pickExportPlace(sets),
      run: (request, password, word) => commands.exportData(request, password, word),
      fileDate: () => localDate(new Date()),
    },
    net: netCore(),
    portfolio: {
      chart: (network, period) => commands.portfolioChart({ network, period }),
      quotes: () => commands.portfolioQuotes(),
    },
    profiles: profilesCore(),
    projects: {
      list: () => commands.listProjects(),
      create: (project) => commands.createProject(project),
      update: (id, project) => commands.updateProject(id, project),
      remove: (id) => commands.deleteProject(id),
    },
    proxies: proxiesCore(),
    spot: spotCore(),
    transfer: {
      quote: (request) => commands.quoteTransfer(request),
      send: (request) => commands.sendTransfer(request),
    },
    transfers: transfersCore(),
    vault: {
      status: () => commands.vaultStatus(),
      createVault: (password) => commands.createVault(password),
      saveRecoveryKey: () => commands.saveRecoveryKey(),
      forgetRecoveryKey: () => commands.forgetRecoveryKey(),
      unlock: (password) => commands.unlock(password),
      recover: (key, newPassword) => commands.recoverVault(key, newPassword),
      wipe: () => commands.wipeVault(),
      pickBackupFile: () => commands.pickBackupFile(),
      restoreBackup: (password) => commands.restoreBackup(password),
      onRestoreProgress: (listener) => {
        const listening = events.restoreProgress.listen((event) => listener(event.payload.percent));
        return () => {
          void listening.then((stop) => stop());
        };
      },
      onStateChange: (listener) => {
        const listening = events.vaultStateChanged.listen((event) => listener(event.payload.state));
        return () => {
          void listening.then((stop) => stop());
        };
      },
      lock: () => commands.lock(),
      touchActivity: () => commands.touchActivity(),
      setAutoLockMinutes: (minutes) => commands.setAutoLockMinutes(minutes),
      revealSecret: (id, password) => commands.revealSecret(id, password),
    },
    wallets: walletsCore(),
  };
}

/**
 * The wallets contract: the list, the panel (W02), the generation (W03), the key file import (W04), assigning,
 * deleting and «Show key» (W05).
 */
/** The data sources and the connection indicator (X02). */
function netCore(): NetService {
  return {
    status: () => commands.netStatus(),
    onChange: (listener) => {
      const listening = events.netStatusChanged.listen((event) => listener(event.payload.status));
      return () => {
        void listening.then((stop) => stop());
      };
    },
    check: () => commands.checkSources().then(() => null),
  };
}

/** The exchanges of the core (E02–E04): the API secret goes in with `connect`, `addSub` and `replaceKeys`. */
function exchangesCore(): ExchangesService {
  return {
    list: () => commands.listExchanges(),
    connect: (request) => commands.connectExchange(request),
    forget: (id) => commands.forgetExchangeAccount(id).then(() => undefined),
    disconnect: (exchange) => commands.disconnectExchange(exchange).then(() => undefined),
    card: (exchange) => commands.listExchangeAccounts(exchange),
    addSub: (request) => commands.addExchangeSubaccount(request),
    replaceKeys: (request) => commands.replaceExchangeKeys(request),
    balances: (accountId) => commands.exchangeBalances(accountId),
    refresh: (exchange) => commands.refreshExchangeBalances(exchange),
  };
}

/** The deposit addresses of the core (E05): the CSV file is chosen and read by the core. */
function depositsCore(): DepositsService {
  return {
    list: (exchange) => commands.listDepositAddresses(exchange),
    set: (exchange, request) => commands.setDepositAddress(exchange, request),
    clear: (exchange, ids) => commands.clearDepositAddresses(exchange, ids),
    pickFile: () => commands.pickAddressFile(),
    importFile: (exchange) => commands.importAddressFile(exchange),
    cancelImport: () => commands.cancelAddressImport().then(() => undefined),
    forgetFile: () => commands.forgetAddressFile().then(() => undefined),
    pull: (exchange) => commands.pullDepositAddresses(exchange),
    onImportProgress: (listener) => counts(events.addressImportProgress, listener),
    onPullProgress: (listener) => counts(events.pullProgress, listener),
  };
}

/** The spot tab of the core (E07): every order is signed in the core inside its run. */
function spotCore(): SpotService {
  return {
    assets: (exchange) => commands.spotAssets(exchange),
    quote: (request) => commands.quoteOrder(request),
    place: (request) => commands.placeOrder(request),
    preview: (request) => commands.previewSale(request),
    sell: (request, typed) => commands.runSale(request, typed),
    retry: (typed) => commands.retrySale(typed),
    stop: () => commands.stopSale().then(() => undefined),
    onProgress: (listener) => {
      const listening = events.saleProgress.listen((event) =>
        listener(event.payload.asset, event.payload.status),
      );
      return () => {
        void listening.then((stop) => stop());
      };
    },
  };
}

function walletsCore(): WalletsService {
  return {
    list: () => commands.listWallets(),
    refresh: () => commands.refreshBalances(null),
    panel: (walletId) => commands.walletPanel(walletId),
    refreshWallet: async (walletId) => {
      await commands.refreshBalances([walletId]);
      await commands.refreshHistory([walletId]);
    },
    networks: () => commands.listGenerationNetworks(),
    generate: (request) =>
      commands.generateWallets({ chains: asChainKeys(request.chains), count: request.count }),
    cancelGenerate: () => commands.cancelGeneration(),
    onGenerateProgress: (listener) => counts(events.generationProgress, listener),
    pickKeyFile: () => commands.pickKeyFile(),
    importKeys: () => commands.importKeyFile(),
    cancelImport: () => commands.cancelImport(),
    onImportProgress: (listener) => counts(events.importProgress, listener),
    deleteKeyFile: async () => {
      await commands.deleteKeyFile();
    },
    forgetKeyFile: () => commands.forgetKeyFile(),
    assign: async (walletIds, profileId) => {
      await commands.assignWallets({ walletIds, profileId });
    },
    remove: async (walletIds) => {
      await commands.deleteWallets(walletIds);
    },
    revealKey: (walletId, password) => commands.revealWalletKey(walletId, password),
    onRevealExpired: revealExpiredListener,
    onRefresh: (listener) => {
      const listening = events.balancesRefresh.listen((event) => listener(event.payload.running));
      return () => {
        void listening.then((stop) => stop());
      };
    },
  };
}

type Counts = { done: number; total: number };

/** Passes a progress event of the core on as two counts; returns the function that stops listening. */
function counts(
  event: { listen: (handler: (event: { payload: Counts }) => void) => Promise<() => void> },
  listener: (done: number, total: number) => void,
) {
  const listening = event.listen((heard) => listener(heard.payload.done, heard.payload.total));
  return () => {
    void listening.then((stop) => stop());
  };
}

export type CoreKind = "tauri" | "stub" | "none";

/**
 * Inside the Tauri window the interface talks to the Rust core, also in `pnpm tauri dev` (a development build);
 * in a plain browser it uses the stub core during development and in the stub build; otherwise nothing (ADR 0030).
 */
export function coreKind(env: { inWindow: boolean; dev: boolean; stubMode: boolean }): CoreKind {
  if (env.inWindow) return "tauri";
  return env.dev || env.stubMode ? "stub" : "none";
}
