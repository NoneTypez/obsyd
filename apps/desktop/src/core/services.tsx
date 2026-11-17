import { createContext, type ReactNode, useContext } from "react";
import type { IssuedRecoveryKey, RevealedSecret, SaveOutcome, VaultStatus } from "./bindings";
import type { ScreenSelection } from "./stub/dev-params";

/**
 * The contracts the interface gets from the core. Modules reach data only through `useService`.
 * Each feature task adds its own contract here; `dev` exists only in the stub core.
 */
export interface CoreServices {
  dev: ScreenSelection;
  shell: ShellStatus;
  vault: VaultService;
}

/**
 * The vault of the core (K01). The calls and types mirror the generated Rust commands; a failed call
 * rejects with a `VaultError`. Two calls return a secret: `revealSecret`, after the password is entered again
 * (drop the value after `hideAfterMs`), and `createVault`, which hands out the recovery key once (ADR 0030):
 * keep it only while the key step is on the screen.
 */
export interface VaultService {
  status: () => Promise<VaultStatus>;
  createVault: (password: string) => Promise<IssuedRecoveryKey>;
  /** The core shows the system "Save as" dialog and writes the key it holds; no path or key goes in. */
  saveRecoveryKey: () => Promise<SaveOutcome>;
  /** The key step is over: the core wipes the key it holds. */
  forgetRecoveryKey: () => Promise<null>;
  unlock: (password: string) => Promise<null>;
  lock: () => Promise<null>;
  /** Call on user input: restarts the auto-lock timer. */
  touchActivity: () => Promise<null>;
  setAutoLockMinutes: (minutes: number) => Promise<null>;
  revealSecret: (id: number, password: string) => Promise<RevealedSecret>;
}

export type Connection = "ok" | "partial" | "off";

/**
 * The data sources behind the connection indicator (SH-04): proper names of the connected networks and
 * exchanges, those that do not answer, and when the last of them answered. The real sources come with X02.
 */
export interface NetSources {
  networks: string[];
  exchanges: string[];
  down: string[];
  lastOk: string;
}

/** What the application shell shows: the rail counters and the connection indicator. */
export interface ShellStatus {
  runsActive: number;
  logErrors: number;
  connection: Connection;
  sources?: NetSources;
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
