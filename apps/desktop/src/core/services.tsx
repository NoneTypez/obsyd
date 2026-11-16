import { createContext, type ReactNode, useContext } from "react";
import type { RevealedSecret, VaultStatus } from "./bindings";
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
 * rejects with a `VaultError`. `revealSecret` is the only call that returns a secret, after the password
 * is entered again; the interface must drop the value after `hideAfterMs`.
 */
export interface VaultService {
  status: () => Promise<VaultStatus>;
  createVault: (password: string) => Promise<null>;
  unlock: (password: string) => Promise<null>;
  lock: () => Promise<null>;
  /** Call on user input: restarts the auto-lock timer. */
  touchActivity: () => Promise<null>;
  setAutoLockMinutes: (minutes: number) => Promise<null>;
  revealSecret: (id: number, password: string) => Promise<RevealedSecret>;
}

export type Connection = "ok" | "partial" | "off";

/** What the application shell shows: the rail counters and the connection indicator. */
export interface ShellStatus {
  runsActive: number;
  logErrors: number;
  connection: Connection;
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
