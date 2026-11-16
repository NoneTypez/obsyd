import type { CoreInfo } from "../bindings";

declare global {
  interface Window {
    /** Set by the bridge in a development build running inside Tauri. */
    __obsyd?: { coreInfo: () => Promise<CoreInfo> } | undefined;
    /** Present only when the page runs inside a Tauri window (or a Tauri mock in tests). */
    __TAURI_INTERNALS__?: unknown;
  }
}
