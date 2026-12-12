import type { UpdateStatus_Serialize } from "./bindings";

export type { UpdateError } from "./bindings";

/** What the core knows about updates: the running version, a newer one when found, a failed question, an install. */
export type UpdateStatus = UpdateStatus_Serialize;

/**
 * The updates of the application (U01, ADR 0113). The core asks the public releases list at start and every six
 * hours and installs a newer version only when the person presses «Update»: it checks the signature, refuses with
 * an `UpdateError` while a run goes on or balances are refreshed, and restarts the application.
 */
export interface UpdatesService {
  status: () => Promise<UpdateStatus>;
  /** «Check for updates»: asks the releases list now. */
  check: () => Promise<UpdateStatus>;
  /** Downloads, checks and installs the found version, then restarts; resolves only when refused or failed. */
  install: () => Promise<null>;
  /** Tells every change of the status; returns the way to stop listening. */
  onStatus: (listener: (status: UpdateStatus) => void) => () => void;
  /** Tells how far the download has got, 0 to 100; returns the way to stop listening. */
  onProgress: (listener: (percent: number) => void) => () => void;
}
