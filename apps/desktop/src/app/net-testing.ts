import type { NetService, NetStatus } from "../core/net-service";

/** A net service for tests: answers with `start`, `tell` sends a change, `checks` counts «Retry». */
export function fakeNet(start: NetStatus): NetService & {
  tell: (status: NetStatus) => void;
  checks: () => number;
} {
  const listeners = new Set<(status: NetStatus) => void>();
  let checks = 0;
  return {
    status: () => Promise.resolve(start),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    check: () => {
      checks += 1;
      return Promise.resolve(null);
    },
    tell: (status) => {
      for (const listener of listeners) listener(status);
    },
    checks: () => checks,
  };
}

/** A state with no source in any group, as before the first round. */
export function emptyStatus(connection: NetStatus["connection"]): NetStatus {
  return { connection, networks: [], exchanges: [], rates: [], lastOk: null };
}
