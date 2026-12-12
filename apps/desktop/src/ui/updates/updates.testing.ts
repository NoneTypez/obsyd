import { vi } from "vitest";
import type { UpdateStatus, UpdatesService } from "../../core/updates-service";

/** An updates service for tests: `tell` plays a status change and `progress` a download step of the core. */
export function fakeUpdates(
  status: Partial<UpdateStatus> = {},
  install: () => Promise<null> = async () => Promise.reject("Failed"),
) {
  let current: UpdateStatus = {
    current: "0.1.1",
    available: null,
    failed: false,
    checked: true,
    installing: false,
    ...status,
  };
  const statusListeners = new Set<(status: UpdateStatus) => void>();
  const progressListeners = new Set<(percent: number) => void>();
  const service = {
    status: vi.fn(async () => current),
    check: vi.fn(async () => current),
    install: vi.fn(install),
    onStatus: (listener: (status: UpdateStatus) => void) => {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    onProgress: (listener: (percent: number) => void) => {
      progressListeners.add(listener);
      return () => progressListeners.delete(listener);
    },
  } satisfies UpdatesService;
  return {
    service,
    tell: (next: Partial<UpdateStatus>) => {
      current = { ...current, ...next };
      for (const listener of statusListeners) listener(current);
    },
    progress: (percent: number) => {
      for (const listener of progressListeners) listener(percent);
    },
  };
}
