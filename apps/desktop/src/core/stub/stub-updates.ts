import type { UpdateError, UpdateStatus, UpdatesService } from "../updates-service";
import type { ScreenSelection } from "./dev-params";

/** The running version of the stub: the reference's, as «About» of the stub shows it (`D.settings.version`). */
export const STUB_VERSION = "0.1.0";
const NEWER = "0.2.0";
const NOTES = "Faster Solana refresh.\nThe version in Settings → General.";

/** The states of the updates the stub opens from `overlay=update-*` (U01; no reference state draws them). */
const PRESETS: Record<
  string,
  { status: Partial<UpdateStatus>; progress?: number; refusal?: UpdateError }
> = {
  "update-available": { status: { available: { version: NEWER, notes: NOTES } } },
  "update-installing": {
    status: { available: { version: NEWER, notes: NOTES }, installing: true },
    progress: 42,
  },
  "update-failed": { status: { failed: true } },
  "update-runs": { status: { available: { version: NEWER, notes: NOTES } }, refusal: "RunsActive" },
};

/**
 * The updates of the stub core. Without an `overlay=update-*` the stub knows no newer version, so the screens of
 * the reference draw no update banner. «Update» is refused (`RunsActive` in its preset, else `Failed`): the stub
 * never restarts.
 */
export function createStubUpdates(selection: Pick<ScreenSelection, "overlay">): UpdatesService {
  const preset = PRESETS[selection.overlay ?? ""];
  const status: UpdateStatus = {
    current: STUB_VERSION,
    available: null,
    failed: false,
    checked: true,
    installing: false,
    ...preset?.status,
  };
  const listeners = new Set<(status: UpdateStatus) => void>();
  return {
    status: async () => status,
    check: async () => status,
    install: async () => {
      throw preset?.refusal ?? "Failed";
    },
    onStatus: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onProgress: (listener) => {
      if (preset?.progress !== undefined) listener(preset.progress);
      return () => undefined;
    },
  };
}
