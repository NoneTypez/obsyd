import { createContext, type ReactNode, useContext } from "react";
import type { BatchService } from "./batch-service";
import type {
  BackupFileInfo,
  BackupSaved,
  IssuedRecoveryKey,
  RestoreReport,
  RevealedSecret,
  SaveOutcome,
  VaultState,
  VaultStatus,
} from "./bindings";
import type { DashboardService } from "./dashboard-service";
import type { DepositsService } from "./deposits-service";
import type { EvmService } from "./evm-service";
import type { ExchangesService } from "./exchanges-service";
import type { ExportService } from "./export-service";
import type { LogService } from "./log-service";
import type { NetService } from "./net-service";
import type { PluginsService } from "./plugins-service";
import type { PortfolioService } from "./portfolio-service";
import type { PositionsService } from "./positions-service";
import type { ProfilesService } from "./profiles-service";
import type { ProjectsService } from "./projects-service";
import type { ProxiesService } from "./proxies-service";
import type { RunsService } from "./runs-service";
import type { SettingsService } from "./settings-service";
import type { SpotService } from "./spot-service";
import type { ScreenSelection } from "./stub/dev-params";
import type { TransferService } from "./transfer-service";
import type { TransfersService } from "./transfers-service";
import type { UpdatesService } from "./updates-service";
import type { WalletsService } from "./wallets-service";

/** The contracts of the core; modules reach data only through `useService`. `dev` exists only in the stub core. */
export interface CoreServices {
  batch: BatchService;
  dashboard: DashboardService;
  deposits: DepositsService;
  dev: ScreenSelection;
  evm: EvmService;
  exchanges: ExchangesService;
  export: ExportService;
  log: LogService;
  net: NetService;
  plugins: PluginsService;
  portfolio: PortfolioService;
  positions: PositionsService;
  profiles: ProfilesService;
  projects: ProjectsService;
  proxies: ProxiesService;
  runs: RunsService;
  settings: SettingsService;
  shell: ShellStatus;
  spot: SpotService;
  transfer: TransferService;
  transfers: TransfersService;
  updates: UpdatesService;
  vault: VaultService;
  wallets: WalletsService;
}

/**
 * The vault of the core (K01). The calls and types mirror the generated Rust commands; a failed call
 * rejects with a `VaultError`. Three calls return a secret: `revealSecret`, after the password is entered again
 * (drop the value after `hideAfterMs`), and `createVault` and `recover`, which hand out the recovery key once
 * (ADR 0030, 0031): keep it only while the key step is on the screen.
 */
export interface VaultService {
  status: () => Promise<VaultStatus>;
  createVault: (password: string) => Promise<IssuedRecoveryKey>;
  /** The core shows the system "Save as" dialog and writes the key it holds; no path or key goes in. */
  saveRecoveryKey: () => Promise<SaveOutcome>;
  /** The key step is over: the core wipes the key it holds. */
  forgetRecoveryKey: () => Promise<null>;
  unlock: (password: string) => Promise<null>;
  /** Signs in with the recovery key and sets a new master password; returns the new recovery key once (ADR 0031). */
  recover: (key: string, newPassword: string) => Promise<IssuedRecoveryKey>;
  /** Deletes the vault and all its data; only a locked vault (ADR 0031). The typed word is checked by the screen. */
  wipe: () => Promise<null>;
  /**
   * The core shows the system "Open" dialog for a backup and keeps the chosen path; the window gets the name and
   * the size only, and `null` when the dialog was closed (ADR 0032).
   */
  pickBackupFile: () => Promise<BackupFileInfo | null>;
  /**
   * Restores the chosen backup onto a clean install under its own password, which becomes the master password.
   * The restored vault is open and has no recovery key.
   */
  restoreBackup: (password: string) => Promise<RestoreReport>;
  /** Tells how far the restore has got, 0 to 100; returns the way to stop listening. */
  onRestoreProgress: (listener: (percent: number) => void) => () => void;
  /** Tells every change of the state (a lock by the timer included); returns the way to stop listening. */
  onStateChange: (listener: (state: VaultState) => void) => () => void;
  lock: () => Promise<null>;
  /** Call on user input: restarts the auto-lock timer. */
  touchActivity: () => Promise<null>;
  setAutoLockMinutes: (minutes: number) => Promise<null>;
  /** A new master password after the current one (S04, ADR 0100); the records stay as they are. */
  changePassword: (current: string, next: string) => Promise<null>;
  /** A new recovery key after the password, returned once; the old key stops working (S04). */
  issueRecoveryKey: (password: string) => Promise<IssuedRecoveryKey>;
  revealSecret: (id: number, password: string) => Promise<RevealedSecret>;
  /**
   * Exports a backup sealed with the master password (S05, ADR 0101): the core checks the password, shows "Save as"
   * and writes the file; `null` is a closed dialog. Refusals are `BackupError` names.
   */
  exportBackup: (password: string) => Promise<BackupSaved | null>;
  /**
   * Replaces the open vault with the backup `pickBackupFile` chose, after the typed word; the backup's password
   * becomes the master password. Refusals are `BackupError` names.
   */
  replaceFromBackup: (password: string, word: string) => Promise<RestoreReport>;
}

export type { Connection } from "./net-service";

/** A run that goes on, as the auto-lock screen lists it. The real runs come with RN01; money is raw cents. */
export interface ActiveRun {
  id: string;
  project: string;
  plugin: string;
  done: number;
  total: number;
  spentCents: bigint;
  limitCents: bigint;
  minutesLeft: number;
}

/** The rail counters of the application shell; the connection is the `net` service (X02). */
export interface ShellStatus {
  runsActive: number;
  logErrors: number;
  /** The runs behind `runsActive`, for the auto-lock screen; the stub core serves demo runs. */
  runs?: ActiveRun[];
}

const ServicesContext = createContext<Partial<CoreServices>>({});

export function ServicesProvider(props: { services: Partial<CoreServices>; children: ReactNode }) {
  return (
    <ServicesContext.Provider value={props.services}>{props.children}</ServicesContext.Provider>
  );
}

/** Returns the service, or undefined when the core does not offer it (show an empty state then). */
export function useService<K extends keyof CoreServices>(key: K): CoreServices[K] | undefined {
  return useContext(ServicesContext)[key];
}
